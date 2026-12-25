import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { PostgresDatabase, migrate, studentIdForUser } from '@jumptotech/progress';
import { assignmentRouter } from '../src/assignments.js';
const url = process.env.TEST_DATABASE_URL;
it.runIf(process.env.RUN_DB_TESTS === '1' && !!url)(
  'grades fresh server passes once under concurrency, protects access and audits overrides',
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
    const labs = ['LINUX-001', 'LINUX-002', 'LINUX-003'];
    let allow = false;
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
        {
          decide: async () => ({ allowed: allow }),
          allowedWithin: async (_tx: unknown, ids: ReadonlySet<string>) => (allow ? new Set(ids) : new Set()),
        },
        { list: () => [...labs, 'TF-014'].map((id) => ({ id, track: 'linux' })) },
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
      async function pass(lab: string, old: boolean) {
        await db.query(
          "INSERT INTO lab_attempts(attempt_id,student_id,lab_id,track,session_id,status,started_at,completed_at,check_count,updated_at) VALUES($1,$2,$3,'linux',$4,'PASSED',now()-interval '2 days',CASE WHEN $5 THEN now()-interval '1 day' ELSE now() END,1,now())",
          [randomUUID(), sid, lab, randomUUID(), old],
        );
      }
      await pass(labs[0]!, true);
      const coach = client(owner),
        learner = client(student);
      const directory = (await coach.get('/').expect(200)).body.data;
      expect(directory.labs.map((l: { id: string }) => l.id)).toEqual(labs);
      const target = directory.students[0].id;
      const draft = {
        action: 'save',
        title: 'Automatic',
        instructions: '',
        mode: 'Automatic',
        pass: 80,
        limit: 0,
        labs,
        groups: [],
        students: [target],
        due: Date.now() + 3600000,
        opens: 0,
        revision: 0,
      };
      const saved = await coach.post('/').send(draft).expect(200);
      const id = saved.body.data.tasks[0].id;
      await coach.post('/').send({ id, action: 'publish', revision: 1 }).expect(200);
      const start = { id, action: 'start', version: 0 };
      await learner.post('/').send(start).expect(400);
      allow = true;
      await learner.post('/').send(start).expect(200);
      for (const lab of labs.slice(1)) await pass(lab, false);
      const live = (await learner.get('/').expect(200)).body.data.tasks[0].work[0];
      expect(live.passed).toEqual(labs.slice(1));
      expect(live.attempts).toBe(0);
      const attempt = (version: number) => learner.post('/').send({ action: 'submit', id, version });
      const responses = await Promise.all([attempt(1), attempt(1)]);
      expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
      const state = async () => (await learner.get('/').expect(200)).body.data.tasks[0].work[0];
      expect(await state()).toMatchObject({ score: 66, attempts: 1, complete: false });
      await pass(labs[0]!, false);
      await attempt(2).expect(200);
      expect(await state()).toMatchObject({ score: 100, attempts: 2, complete: true });
      const override = {
        action: 'override',
        id,
        version: 3,
        student: target,
        text: 'Review',
        reason: 'Fixture correction',
        score: 92,
      };
      await coach.post('/').send(override).expect(200);
      expect(JSON.stringify(await state())).not.toContain(override.reason);
      expect(
        (
          await db.query(
            "SELECT command->>'reason' reason FROM assignment_audit WHERE actor=$1 AND command->>'action'='override' AND recorded_at IS NOT NULL",
            [owner],
          )
        ).rows,
      ).toEqual([{ reason: override.reason }]);
      const copy = await coach
        .post('/')
        .send({ ...draft, revision: 2, prior: true })
        .expect(200);
      const next = copy.body.data.tasks[1].id;
      await coach.post('/').send({ id: next, action: 'publish', revision: 3 }).expect(200);
      expect((await learner.get('/')).body.data.tasks[1].work[0].passed).toEqual(labs);
    } finally {
      await db.close();
    }
  },
);
