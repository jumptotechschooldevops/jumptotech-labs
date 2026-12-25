import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { PostgresDatabase, migrate } from '@jumptotech/progress';
import { Course, empty } from '../src/certification/course.js';
import { expireDue } from '../src/certification/router.js';
import type { Progress } from '../src/certification/types.js';

const url = process.env.TEST_DATABASE_URL;
it.runIf(process.env.RUN_DB_TESTS === '1' && !!url)(
  'persists the server deadline exactly once across competing sweeps',
  async () => {
    const db = PostgresDatabase.fromConfig({
      url: url!,
      ssl: false,
      maxConnections: 4,
      connectionTimeoutMs: 5000,
      idleTimeoutMs: 5000,
      statementTimeoutMs: 10000,
      applicationName: 'certification-expiry-test',
    });
    const id = randomUUID();
    try {
      await migrate(db);
      const course = Course.preview();
      const s = empty();
      course.run(s, 1000, { action: 'start', key: 'E1', revision: 0 });
      const attempt = s.attempts[0]!;
      course.run(s, 2000, {
        action: 'save',
        key: attempt.id,
        index: 1,
        values: [0],
        flag: true,
        revision: s.revision,
      });
      await db.query(
        "INSERT INTO users (user_id,issuer,subject) VALUES ($1,'urn:certification:fixture',$2)",
        [id, randomUUID()],
      );
      await db.query(
        'INSERT INTO certification_progress (user_id,course_version,state) VALUES ($1,$2,$3::jsonb)',
        [id, course.version, JSON.stringify(s)],
      );
      const load = async () =>
        (
          await db.query<{ state: Progress }>(
            'SELECT state FROM certification_progress WHERE user_id=$1 AND course_version=$2',
            [id, course.version],
          )
        ).rows[0]!.state;
      await expireDue(db, course, attempt.deadline! - 1);
      expect(await load()).toEqual(s);
      await Promise.all([
        expireDue(db, course, attempt.deadline!),
        expireDue(db, course, attempt.deadline! + 60000),
      ]);
      const after = await load();
      expect(after.revision).toBe(s.revision + 1);
      expect(after.attempts[0]).toMatchObject({
        ended: attempt.deadline,
        flags: attempt.flags,
        answers: attempt.answers,
        result: { passed: false },
      });
      expect(after.attempts[0]!.result!.points).toBeLessThanOrEqual(1);
      expect(() =>
        course.run(after, attempt.deadline! + 1, {
          action: 'save',
          key: attempt.id,
          index: 2,
          values: [0],
          revision: after.revision,
        }),
      ).toThrow();
      await expireDue(db, course, attempt.deadline! + 120000);
      expect(await load()).toEqual(after);
    } finally {
      try {
        await db.query("DELETE FROM users WHERE user_id=$1 AND issuer='urn:certification:fixture'", [id]);
      } finally {
        await db.close();
      }
    }
  },
);
