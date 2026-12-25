import { randomUUID } from 'node:crypto';
import { describe, it, beforeEach, beforeAll, afterAll, expect, vi } from 'vitest';
import { PostgresDatabase, migrate } from '@jumptotech/progress';
import { assignmentKey } from '../src/assignments.js';
import { beginAssignedExam, finishAssignedExam } from '../src/assignmentExams.js';

const url = process.env.TEST_DATABASE_URL;
describe.runIf(process.env.RUN_DB_TESTS === '1' && !!url)('assigned exam transaction', () => {
  let db: PostgresDatabase;
  const learner = { source: 'oidc', role: 'STUDENT', userId: randomUUID() };
  const other = { ...learner, userId: randomUUID() };
  const ref = {
    ownerId: randomUUID(),
    assignmentId: randomUUID(),
    assignmentVersion: 2,
    courseVersion: 'cyber-draft-1',
  };
  const catalog = [
    {
      id: 'CY-S-1',
      minutes: 60,
      passingPercent: 75,
      items: Array.from({ length: 60 }, (_, i) => ({ id: String(i) })),
    },
  ];
  const now = Date.now();
  const second = randomUUID();
  const book = (mode = 'Automatic', extension?: number) => ({
    tasks: [ref.assignmentId, second].map((id) => ({
      id,
      mode,
      assignmentVersion: 2,
      certificationTarget: { kind: 'exam', version: ref.courseVersion, id: 'CY-S-1' },
      published: true,
      archived: false,
      labs: [],
      opens: now - 1000,
      due: now + 30000,
      work: [{ student: assignmentKey(learner.userId), extension }],
    })),
  });
  beforeAll(async () => {
    db = PostgresDatabase.fromConfig({
      url: url!,
      ssl: false,
      maxConnections: 4,
      connectionTimeoutMs: 5000,
      idleTimeoutMs: 5000,
      statementTimeoutMs: 10000,
      applicationName: 'jumptotech-labs-tests',
    });
    await migrate(db);
    for (const id of [learner.userId, other.userId, ref.ownerId]) {
      await db.query("INSERT INTO users(user_id,issuer,subject,role) VALUES ($1,'local-test',$2,$3)", [
        id,
        id,
        id === ref.ownerId ? 'INSTRUCTOR' : 'STUDENT',
      ]);
      await db.query('INSERT INTO certification_progress(user_id,course_version) VALUES($1,$2)', [
        id,
        ref.courseVersion,
      ]);
    }
    await db.query('INSERT INTO assignment_books(owner_id,book) VALUES($1,$2)', [
      ref.ownerId,
      JSON.stringify(book()),
    ]);
  });
  afterAll(async () => {
    await db.close();
  });
  const change = (mode = 'Automatic', extension?: number) =>
    db.query('UPDATE assignment_books SET book=$2 WHERE owner_id=$1', [
      ref.ownerId,
      JSON.stringify(book(mode, extension)),
    ]);
  beforeEach(async () => {
    vi.restoreAllMocks();
    await db.query('DELETE FROM assignment_exams WHERE owner_id=$1', [ref.ownerId]);
    await change();
  });
  const start = () => db.transaction((tx) => beginAssignedExam(tx, learner, ref, catalog));
  const finish = (id: string, r = ref) => db.transaction((tx) => finishAssignedExam(tx, learner, r, id));
  async function result(
    a: Awaited<ReturnType<typeof start>>,
    points = 45,
    expired = false,
    ended = a.started,
  ) {
    const history = [
      { ...a, points, expired, ended, ids: catalog[0]!.items.map((q) => q.id), answers: { private: true } },
    ];
    await db.query('UPDATE certification_progress SET state=$2 WHERE user_id=$1', [
      learner.userId,
      JSON.stringify({ history }),
    ]);
  }
  it('rejects foreign recipients, non-OIDC and stale versions', async () => {
    for (const user of [other, { ...learner, source: 'dev' }, { ...learner, role: 'ADMIN' }])
      await expect(db.transaction((tx) => beginAssignedExam(tx, user, ref, catalog))).rejects.toThrow(
        /context/,
      );
    await expect(
      db.transaction((tx) => beginAssignedExam(tx, learner, { ...ref, assignmentVersion: 1 }, catalog)),
    ).rejects.toThrow(/context/);
  });
  it('serializes starts and rejects independent, missing and cross-assignment results', async () => {
    const pair = await Promise.allSettled([start(), start()]);
    expect(pair.filter((p) => p.status === 'fulfilled')).toHaveLength(1);
    const a = pair.find((p) => p.status === 'fulfilled')!.value;
    await expect(finish(a.id)).rejects.toThrow(/context/);
    const free = { ...a, id: randomUUID() };
    await result(free);
    await expect(finish(free.id)).rejects.toThrow(/context/);
    await result(a);
    await expect(finish(a.id, { ...ref, assignmentId: second })).rejects.toThrow(/context/);
    await expect(finish(a.id, { ...ref, assignmentVersion: 3 })).rejects.toThrow(/context/);
    const events = await Promise.all([finish(a.id), finish(a.id)]);
    expect(events[0]).toEqual(events[1]);
    expect(events[0]).toMatchObject({ automaticCredit: true, passed: true, score: 45 });
    expect(JSON.stringify(events)).not.toContain('private');
  });
  it.each(['Hybrid', 'Instructor'])('requires manual review for %s', async (mode) => {
    await change(mode);
    const a = await start();
    await result(a, 60);
    expect(await finish(a.id)).toMatchObject({ passed: true, automaticCredit: false });
  });
  it('records late expiry without awarding credit', async () => {
    const a = await start();
    vi.spyOn(Date, 'now').mockReturnValue(a.deadline);
    await result(a, 60, true, a.deadline);
    expect(await finish(a.id)).toMatchObject({ eligible: false, automaticCredit: false });
  });
  it('honors individual extension and exact expiry, rejects manual boundary', async () => {
    const a = await start();
    await change('Automatic', a.deadline);
    vi.spyOn(Date, 'now').mockReturnValue(a.deadline);
    await result(a, 45, false, a.deadline);
    await expect(finish(a.id)).rejects.toThrow(/context/);
    await result(a, 45, true, a.deadline);
    expect(await finish(a.id)).toMatchObject({ expired: true, automaticCredit: true });
  });
  it('does not round up below threshold', async () => {
    const a = await start();
    await result(a, 44);
    expect(await finish(a.id)).toMatchObject({ passed: false, automaticCredit: false });
  });
  it('keeps the latest eligible result when an earlier success is replayed', async () => {
    const first = await start();
    await result(first, 60);
    const event = await finish(first.id);
    const next = await start();
    await result(next, 44);
    await finish(next.id);
    expect(await finish(first.id)).toEqual(event);
    const latest = await db.query(
      'SELECT attempt_id FROM assignment_exam_latest WHERE owner_id=$1 AND learner_id=$2',
      [ref.ownerId, learner.userId],
    );
    expect(latest.rows).toEqual([{ attempt_id: next.id }]);
  });
  it('rejects mismatched history even when the form and time match', async () => {
    const a = await start();
    await result({ ...a, assignmentId: second });
    await expect(finish(a.id)).rejects.toThrow(/context/);
    await expect(db.transaction(tx => finishAssignedExam(tx, other, ref, a.id))).rejects.toThrow(/context/);
  });
});
