// Internal synthetic assigned-exam fixture. This does not mount a student route.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate, PostgresDatabase } from '@jumptotech/progress';
import { assignmentKey } from '../../apps/api/src/assignments.js';
import { beginAssignedExam, finishAssignedExam } from '../../apps/api/src/assignmentExams.js';

const command = process.argv[2];
const url = new URL(process.env.CYBER_EXAM_DATABASE_URL ?? '');
assert(command === 'seed' || command === 'verify');
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.username, 'jumptotech');
assert.equal(url.pathname, command === 'seed' ? '/cyber_exam_source' : '/cyber_exam_restored');
const db = PostgresDatabase.fromConfig({
  url: url.href, ssl: false, maxConnections: 2, connectionTimeoutMs: 5000,
  idleTimeoutMs: 5000, statementTimeoutMs: 10000, applicationName: 'cyber-r007-exam-fixture',
});

const issuer = 'urn:jumptotech:synthetic-exam-007';
const courseVersion = 'synthetic-assigned-exam-007';
const form = {
  id: 'SYN-007', minutes: 5, passingPercent: 75,
  items: [{ id: 'SYN-1', answer: 1 }, { id: 'SYN-2', answer: 0 }],
};

async function seed() {
  await migrate(db);
  // A new disposable database is required. Nothing here overwrites existing rows.
  const learner = { userId: randomUUID(), role: 'STUDENT', source: 'oidc' };
  const ref = { ownerId: randomUUID(), assignmentId: randomUUID(), assignmentVersion: 1, courseVersion };
  const opens = Date.now() - 1000;
  for (const [user, role] of [[learner.userId, learner.role], [ref.ownerId, 'INSTRUCTOR']]) {
    await db.query('INSERT INTO users(user_id,issuer,subject,role) VALUES($1,$2,$3,$4)', [user, issuer, user, role]);
  }
  await db.query('INSERT INTO certification_progress(user_id,course_version) VALUES($1,$2)', [learner.userId, courseVersion]);
  await db.query('INSERT INTO assignment_books(owner_id,book) VALUES($1,$2)', [ref.ownerId, JSON.stringify({
    tasks: [{
      id: ref.assignmentId, assignmentVersion: 1,
      certificationTarget: { kind: 'exam', id: form.id, version: courseVersion },
      published: true, archived: false, labs: [], mode: 'Automatic',
      opens, due: opens + 15 * 60000, work: [{ student: assignmentKey(learner.userId) }],
    }],
  })]);

  const history: object[] = [];
  for (const [answers, expectedCredit] of [[[1, 0], true], [[0, 0], false]] as const) {
    const result = await db.transaction(async (tx) => {
      const a = await beginAssignedExam(tx, learner, ref, [form]);
      const points = form.items.filter(({ answer }, i) => answer === answers[i]).length;
      history.push({ ...a, ended: a.started, expired: false, ids: form.items.map(({ id }) => id), points, answers });
      await tx.query(
        'UPDATE certification_progress SET state=$3::jsonb WHERE user_id=$1 AND course_version=$2',
        [learner.userId, courseVersion, JSON.stringify({ history })],
      );
      const event = await finishAssignedExam(tx, learner, ref, a.id);
      assert.deepEqual(await finishAssignedExam(tx, learner, ref, a.id), event);
      return event;
    });
    assert.equal((result as { automaticCredit: boolean }).automaticCredit, expectedCredit);
  }
}

async function verify() {
  const { rows: records } = await db.query<{ state: { history: { id: string; points: number; answers: number[] }[] } }>(
    'SELECT p.state FROM certification_progress p JOIN users u USING(user_id) WHERE u.issuer=$1 AND p.course_version=$2',
    [issuer, courseVersion],
  );
  assert.equal(records.length, 1);
  const history = records[0]!.state.history;
  assert.deepEqual(history.map(({ points, answers }) => ({ points, answers })), [
    { points: 2, answers: [1, 0] }, { points: 1, answers: [0, 0] },
  ]);
  const { rows } = await db.query<{
    id: string; completion: { score: number; total: number; passed: boolean; automaticCredit: boolean };
  }>(
    'SELECT attempt_id id, completion FROM assignment_exams WHERE course_version=$1 ORDER BY sequence_id',
    [courseVersion],
  );
  assert.equal(rows.length, 2);
  for (const [i, { id, completion }] of rows.entries()) {
    assert.equal(id, history[i]!.id);
    assert.equal(completion.total, 2);
    assert.equal(completion.score, history[i]!.points);
    assert.equal(completion.passed, i === 0);
    assert.equal(completion.automaticCredit, i === 0);
    assert(!Object.hasOwn(completion, 'answers'));
  }
  const latest = await db.query('SELECT attempt_id FROM assignment_exam_latest WHERE course_version=$1', [courseVersion]);
  assert.deepEqual(latest.rows, [{ attempt_id: history[1]!.id }]);
  console.log('Two synthetic submissions: scores, attempt history, latest result and credit verified.');
}

try {
  if (command === 'seed') await seed();
  await verify();
} finally {
  await db.close();
}
