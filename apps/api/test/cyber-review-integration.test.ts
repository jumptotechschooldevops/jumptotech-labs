import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';
import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { PostgresDatabase, migrate, studentIdForUser } from '@jumptotech/progress';
import { assignmentRouter } from '../src/assignments.js';
const url = process.env.TEST_DATABASE_URL;
it.runIf(process.env.RUN_DB_TESTS === '1' && !!url)(
  'keeps mismatched historical attempts out of review and requires explicit approval for all 58 labs',
  async () => {
    const db = PostgresDatabase.fromConfig({
      url: url!,
      ssl: false,
      maxConnections: 6,
      connectionTimeoutMs: 5000,
      idleTimeoutMs: 5000,
      statementTimeoutMs: 10000,
      applicationName: 'assignment-test',
    });
    const issuer = 'urn:assignment:' + randomUUID();
    const owner = randomUUID(),
      student = randomUUID();
    const sid = studentIdForUser(student);
    const registry = await realCatalog();
    const client = (id: string) => {
      const app = express();
      app.use(express.json(), (req, _res, next) => {
        req.user = {
          userId: id,
          role: id === owner ? 'INSTRUCTOR' : 'STUDENT',
          issuer,
          subject: id,
          source: 'oidc',
        };
        next();
      });
      const deps = [
        { decide: async () => ({ allowed: true }) },
        registry,
        {},
        true,
      ] as unknown as Parameters<typeof assignmentRouter> extends [unknown, ...infer R] ? R : never;
      app.use(assignmentRouter(db, ...deps));
      return request(app);
    };
    try {
      await migrate(db);
      await db.query(
        "INSERT INTO users(user_id,issuer,subject,role) VALUES($1,$3,'owner','INSTRUCTOR'),($2,$3,'learner','STUDENT')",
        [owner, student, issuer],
      );
      await db.query(
        "INSERT INTO students(student_id,identity_source,created_at,last_seen_at) VALUES($1,'oidc',now(),now())",
        [sid],
      );
      const coach = client(owner);
      const learner = client(student);
      const directory = (await coach.get('/').expect(200)).body.data;
      const target = directory.students[0].id;
      const labs = directory.labs
        .filter((l: { track: string; auto: boolean }) => l.track === 'cybersecurity' && !l.auto)
        .map((l: { id: string }) => l.id) as string[];
      expect(labs).toHaveLength(58);
      const draft = {
        action: 'save', title: 'Review', instructions: '', mode: 'Hybrid', pass: 80, limit: 0,
        labs, groups: [], students: [target], due: Date.now() + 3600000, opens: 0, revision: 0, prior: true,
      };
      const saved = await coach.post('/').send(draft).expect(200);
      const id = saved.body.data.tasks[0].id;
      await coach.post('/').send({ id, action: 'publish', revision: 1 }).expect(200);
      await learner.post('/').send({ action: 'start', id, version: 0 }).expect(200);
      const pass = async (lab: string, track: string) => db.query(
        `INSERT INTO lab_attempts
           (attempt_id,student_id,lab_id,track,session_id,status,started_at,completed_at,check_count,updated_at)
         VALUES ($1,$2,$3,$4,$5,'PASSED',now()-interval '2 days',now()-interval '1 day',1,now())`,
        [randomUUID(), sid, lab, track, randomUUID()],
      );
      // Imported records can carry an unrelated track. A matching ID alone is insufficient.
      await pass('CYB-005', 'linux');
      const state = async () => (await learner.get('/').expect(200)).body.data.tasks[0].work[0];
      expect((await state()).passed).toEqual([]);
      await learner.post('/').send({ action: 'submit', id, version: 1 }).expect(200);
      for (const lab of labs) await pass(lab, 'cybersecurity');
      const review = (action: string, version: number) => coach.post('/').send({
        action, version, id, student: target, score: 92, reason: 'Synthetic review', text: 'Reviewed evidence',
      });
      // Later evidence must not change the earlier submission snapshot.
      await review('approve', 2).expect(400);
      await review('revision', 2).expect(200);
      await learner.post('/').send({ action: 'submit', id, version: 3 }).expect(200);
      await review('feedback', 4).expect(200);
      await review('override', 5).expect(400);
      expect(await state()).toMatchObject({ passed: labs, pending: true, complete: false, score: 100 });
      const race = await Promise.all([review('approve', 5), review('approve', 5)]);
      expect(race.map((r) => r.status).sort()).toEqual([200, 400]);
      const result = await state();
      expect(result).toMatchObject({ pending: false, complete: true, score: 92 });
      expect(result.history.filter((e: { kind: string }) => e.kind === 'approve')).toHaveLength(1);
    } finally {
      await db.close();
    }
  },
  30000,
);
