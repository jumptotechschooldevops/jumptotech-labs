/**
 * PLATFORM-005 — the story's headline claim, end to end against PostgreSQL.
 *
 * "A student can leave the platform, come back later, and see their progress."
 * Everything else can be argued from unit tests; this one has to be shown:
 *
 *   1. a student completes a lab,
 *   2. the sandbox is destroyed,
 *   3. the API process is thrown away — a brand-new app, a brand-new session
 *      manager, a brand-new (empty) container runtime, a brand-new connection
 *      pool — and only the database survives,
 *   4. the dashboard still says the lab is complete.
 *
 * Skipped unless a throwaway database is supplied:
 *
 *   docker run --rm -d --name jtt-test-pg -e POSTGRES_PASSWORD=test \
 *     -e POSTGRES_USER=test -e POSTGRES_DB=jumptotech_labs_test \
 *     -p 127.0.0.1:55432:5432 postgres:16-alpine
 *
 * Named `*-integration` since PLATFORM-006: this suite talks to a real
 * PostgreSQL. It was always gated on RUN_DB_TESTS, but the old name hid the
 * dependency, and `test-classification.test.ts` now refuses that.
 *
 *   RUN_DB_TESTS=1 \
 *   TEST_DATABASE_URL=postgresql://test:test@localhost:55432/jumptotech_labs_test \
 *   npm run test:db
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { Express } from 'express';
import {
  InMemorySessionStore,
  LabRegistry,
  LinuxLabProvider,
  ProviderRegistry,
  SessionManager,
} from '@jumptotech/lab-orchestrator';
import { FakeKubernetes } from '@jumptotech/lab-orchestrator/testing';
import { FakeContainerRuntime } from '@jumptotech/lab-orchestrator/testing/containers';
import {
  DevStudentIdentity,
  PostgresDatabase,
  PostgresProgressRepository,
  ProgressService,
  migrate,
} from '@jumptotech/progress';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { AttemptClosingListener } from '../src/progress.js';
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SECRET = 'integration-test-secret-value';

/**
 * The end state LINUX-001 asks for, so a check can be made to pass.
 *
 * This mirrors `labs/linux/linux-001-files/lab.yaml` and nothing else: the
 * tree is built, and `app.log` lives *only* under `archive`. The lab's last
 * requirement is `path_absent` on `/home/student/project/app.log` — the log
 * had to be moved, not copied — so that path is deliberately never written.
 */
const LINUX_001_SOLUTION: Record<string, Parameters<FakeContainerRuntime['put']>[2]> = {
  '/home/student/project': { type: 'directory', mode: '755' },
  '/home/student/project/config.txt': { type: 'file', mode: '644' },
  '/home/student/project/archive': { type: 'directory', mode: '755' },
  '/home/student/project/archive/app.log': { type: 'file', mode: '644', content: 'boot\n' },
};

const url = process.env.TEST_DATABASE_URL;
const enabled = process.env.RUN_DB_TESTS === '1' && typeof url === 'string' && url.length > 0;

if (!enabled) {
  // eslint-disable-next-line no-console
  console.log(
    '[progress-persistence] skipped — set RUN_DB_TESTS=1 and TEST_DATABASE_URL to run this suite',
  );
  describe.skip('progress survives everything but the database', () => {
    it('needs RUN_DB_TESTS=1 and TEST_DATABASE_URL', () => undefined);
  });
} else {
  describe('progress survives everything but the database', () => {
    let registry: LabRegistry;
    /** Every pool opened by a simulated API process, closed at the end. */
    const pools: PostgresDatabase[] = [];

    beforeAll(async () => {
      registry = await realCatalog();
      expect(registry.loadErrors).toEqual([]);

      /*
       * Pin the helper below to the lab on disk. If LINUX-001's requirements
       * move, this is the assertion that should break — not a persistence
       * assertion eight steps downstream that reads IN_PROGRESS instead of
       * PASSED and looks like a database bug.
       */
      const requirements = registry.get('LINUX-001').requirements;
      const pathOf = (r: (typeof requirements)[number]) => ('path' in r ? r.path : r.type);
      expect(requirements.filter((r) => r.type !== 'path_absent').map(pathOf).sort()).toEqual(
        Object.keys(LINUX_001_SOLUTION).sort(),
      );
      for (const requirement of requirements.filter((r) => r.type === 'path_absent')) {
        expect(Object.keys(LINUX_001_SOLUTION)).not.toContain(pathOf(requirement));
      }

      const db = openPool();
      await migrate(db);
    });

    beforeEach(async () => {
      await pools[0]!.query('TRUNCATE hint_usage, lab_attempts, lab_progress, students CASCADE');
    });

    afterAll(async () => {
      await Promise.all(pools.map((pool) => pool.close().catch(() => undefined)));
    });

    function openPool(): PostgresDatabase {
      const db = PostgresDatabase.fromConfig({
        url: url!,
        ssl: false,
        maxConnections: 4,
        connectionTimeoutMs: 5_000,
        idleTimeoutMs: 5_000,
        statementTimeoutMs: 10_000,
        applicationName: 'jumptotech-labs-tests',
      });
      pools.push(db);
      return db;
    }

    /**
     * One API "process".
     *
     * Everything except the database is fresh, which is the point: the second
     * one shares nothing with the first but the rows.
     */
    function boot(seed = {}): { app: Express; runtime: FakeContainerRuntime } {
      const config = loadConfig({
        TERMINAL_SESSION_SECRET: SECRET,
        LABS_DIR: path.join(repoRoot, 'labs'),
        ALLOWED_ORIGINS: 'http://localhost:3000',
      } as NodeJS.ProcessEnv);

      const runtime = new FakeContainerRuntime({ seed });
      const providers = new ProviderRegistry({ availabilityTtlMs: 0 });
      providers.register({ provider: new LinuxLabProvider({ runtime }) });

      const progress = new ProgressService({
        repository: new PostgresProgressRepository(openPool()),
      });

      const sessions = new SessionManager({
        registry,
        providers,
        store: new InMemorySessionStore(),
        policy: config.policy,
        lifetimes: config.lifetimes,
        namespaceSecret: SECRET,
        listener: new AttemptClosingListener(progress),
      });

      const app = createApp({
        assignmentDb: pools[0]!,
        registry,
        sessions,
        k8s: new FakeKubernetes(),
        config,
        progress: {
          progress,
          identity: new DevStudentIdentity({ studentId: config.progress.devStudentId }),
          store: 'postgres',
          durable: true,
        },
      });

      return { app, runtime };
    }

    function completeLinuxLab(runtime: FakeContainerRuntime, sandbox: string): void {
      for (const [pathName, entry] of Object.entries(LINUX_001_SOLUTION)) {
        runtime.put(sandbox, pathName, entry);
      }
    }

    /** Catalog totals come from the labs on disk, never from a remembered number. */
    const catalogTotal = (): number =>
      registry.tracks().reduce((sum, track) => sum + track.labCount, 0);

    it('records CYB-056 technical evidence only for a complete verified attempt and persists it across restart', async () => {
      const folder = '/home/student/desk/';
      const records = [
        'A1 07:00-07:20 report payroll alerts=0', 'B1 payroll last_heartbeat=06:59',
        'B2 mail last_heartbeat=07:19', 'Q1 payroll expected=60 received=0',
        'Q2 mail expected=60 received=60', 'T1 approved mail maintenance',
      ];
      const { app, runtime } = boot({
        [folder + 'records.txt']: { content: records.join('\n') + '\n' },
        [folder + 'transfer.txt']: { content: 'No alerts. Delivery expected 44, received 41. Give shortfall and hold or close.\n' },
        [folder + 'decision.txt']: { content: 'FEED=payroll\nMISSING=60\nAGE=21\nTRANSFER=3,hold' },
        [folder + 'selection.txt']: { content: '' },
      });
      const started = await request(app).post('/api/labs/CYB-056/start').expect(200);
      const { session, attempt } = started.body.data;
      const path = '/api/sessions/' + session.sessionId;
      const proofs = async () => (await pools[0]!.query(
        'SELECT rubric FROM assignment_evidence WHERE attempt_id=$1', [attempt.attemptId],
      )).rows;
      const check = async () => (await request(app).post(path + '/check').expect(200)).body.data.passed;
      expect(await check()).toBe(false);
      expect(await proofs()).toHaveLength(0);
      runtime.put(session.sandboxRef, folder + 'selection.txt', { content: [records[0], records[1], records[3]].join('\n') });
      expect(await check()).toBe(true);
      expect(await check()).toBe(true);
      await request(app).delete(path);
      const fresh = boot();
      const result = (await request(fresh.app).get('/api/me/progress').expect(200)).body.data;
      expect(result.tracks.find((t: { track: string }) => t.track === 'cybersecurity').labs)
        .toContainEqual(expect.objectContaining({ labId: 'CYB-056', status: 'COMPLETED' }));
      expect(await proofs()).toHaveLength(1);
    });

    it('a student can leave, the platform can restart, and the progress is still there', async () => {
      // --- the first visit --------------------------------------------------
      const first = boot();

      const started = await request(first.app).post('/api/labs/LINUX-001/start');
      expect(started.status, JSON.stringify(started.body)).toBe(200);
      const sessionId = started.body.data.session.sessionId as string;
      const sandboxRef = started.body.data.session.sandboxRef as string;
      const attemptId = started.body.data.attempt.attemptId as string;

      await request(first.app).post(`/api/sessions/${sessionId}/hints`).send({ level: 1 });

      completeLinuxLab(first.runtime, sandboxRef);
      const check = await request(first.app).post(`/api/sessions/${sessionId}/check`);
      expect(check.body.data.passed, JSON.stringify(check.body.data.checks)).toBe(true);

      // The student ends the lab. The container is destroyed for real.
      await request(first.app).delete(`/api/sessions/${sessionId}`);
      expect(first.runtime.containers.has(sandboxRef)).toBe(false);

      // --- the platform restarts -------------------------------------------
      const second = boot();
      // Nothing carried over: no sessions, no sandboxes, no pool, no service.
      expect(second.runtime.containers.size).toBe(0);
      const goneSession = await request(second.app).get(`/api/sessions/${sessionId}`);
      expect(goneSession.status).toBe(404);

      // --- the student comes back ------------------------------------------
      const progress = await request(second.app).get('/api/me/progress');
      expect(progress.status).toBe(200);
      expect(progress.body.data.student.durable).toBe(true);
      expect(progress.body.data.overall).toMatchObject({ completed: 1, total: catalogTotal() });
      const linux = progress.body.data.tracks.find((t: { track: string }) => t.track === 'linux');
      expect(linux.labs[0]).toMatchObject({ labId: 'LINUX-001', status: 'COMPLETED' });

      const attempts = await request(second.app).get('/api/me/attempts');
      expect(attempts.body.data.attempts[0]).toMatchObject({
        attemptId,
        labId: 'LINUX-001',
        status: 'PASSED',
      });
      expect(attempts.body.data.attempts[0].endedAt).not.toBeNull();

      const detail = await request(second.app).get(`/api/me/attempts/${attemptId}`);
      expect(detail.body.data.attempt.hintsUsed).toBe(1);
      expect(detail.body.data.attempt.hints[0].level).toBe(1);
    });

    it('a second visit to a completed lab does not double-count it', async () => {
      const first = boot();
      const one = await request(first.app).post('/api/labs/LINUX-001/start');
      const sessionOne = one.body.data.session.sessionId as string;
      completeLinuxLab(first.runtime, one.body.data.session.sandboxRef as string);
      await request(first.app).post(`/api/sessions/${sessionOne}/check`);
      await request(first.app).delete(`/api/sessions/${sessionOne}`);

      // Back later, on a fresh process, to practise the same lab again.
      const second = boot();
      const two = await request(second.app).post('/api/labs/LINUX-001/start');
      const sessionTwo = two.body.data.session.sessionId as string;
      // The lab is still shown as completed while the new attempt is open.
      const midway = await request(second.app).get('/api/me/progress');
      expect(midway.body.data.overall.completed).toBe(1);

      completeLinuxLab(second.runtime, two.body.data.session.sandboxRef as string);
      await request(second.app).post(`/api/sessions/${sessionTwo}/check`);

      const after = await request(second.app).get('/api/me/progress');
      // Still one completed lab in the whole catalog: a second pass of the same
      // lab is practice, not new progress.
      expect(after.body.data.overall.completed).toBe(1);
      const linux = after.body.data.tracks.find((t: { track: string }) => t.track === 'linux');
      expect(linux.labs[0].completionCount).toBe(2);
      expect(linux.labs[0].attemptCount).toBe(2);

      const attempts = await request(second.app).get('/api/me/attempts');
      expect(attempts.body.data.attempts).toHaveLength(2);
      expect(attempts.body.data.attempts.every((a: { status: string }) => a.status === 'PASSED')).toBe(
        true,
      );
    });
  });
}
