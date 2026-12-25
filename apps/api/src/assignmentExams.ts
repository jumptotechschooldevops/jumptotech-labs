// Internal hooks for the certification store. Use the same transaction as the
// server's active/history update. Never mount as a client event receiver.
import { randomUUID } from 'node:crypto';
import type { PostgresDatabase } from '@jumptotech/progress';
import { assignmentKey, gradingTypes } from './assignments.js';

type Tx = Parameters<Parameters<PostgresDatabase['transaction']>[0]>[0];
type Principal = { userId: string; role: string; source: string };
type Ref = { ownerId: string; assignmentId: string; assignmentVersion: number; courseVersion: string };
type CatalogForm = { id: string; minutes: number; passingPercent: number; items: readonly { id: string }[] };
type Target = { version: string; kind: 'exam'; id: string };
type ExamTask = {
  id: string;
  assignmentVersion: number;
  certificationTarget: Target;
  labs: string[];
  published: boolean;
  archived: boolean;
  opens: number;
  due: number;
  mode: string;
  work: { student: string; extension?: number }[];
};
type Result = {
  assignmentId: string;
  assignmentVersion: number;
  id: string;
  started: number;
  deadline: number;
  ended: number;
  expired: boolean;
  form: string;
  points: number;
  ids: string[];
};
function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid assigned exam context');
}
async function context(tx: Tx, user: Principal, ref: Ref) {
  check(user.source === 'oidc' && user.role === 'STUDENT');
  const { rows } = await tx.query<{
    state: { active?: unknown; history?: Result[] };
    book: { tasks: ExamTask[] };
  }>(
    `SELECT p.state,b.book FROM certification_progress p
 JOIN users u ON u.user_id=p.user_id AND u.role='STUDENT'
 JOIN users instructor ON instructor.user_id=$3 AND instructor.issuer=u.issuer AND instructor.role IN ('INSTRUCTOR','ADMIN')
 JOIN assignment_books b ON b.owner_id=instructor.user_id
 WHERE p.user_id=$1 AND p.course_version=$2 FOR UPDATE OF p,b`,
    [user.userId, ref.courseVersion, ref.ownerId],
  );
  const row = rows[0];
  const task = row?.book.tasks.find((t) => t.id === ref.assignmentId);
  const work = task?.work.find((w) => w.student === assignmentKey(user.userId));
  check(
    row &&
      task &&
      work &&
      task.published &&
      task.labs.length === 0 &&
      task.assignmentVersion === ref.assignmentVersion,
  );
  const target = task.certificationTarget;
  check(target?.version === ref.courseVersion && target.kind === 'exam' && target.id !== 'practice');
  const due = work.extension ?? task.due;
  const gradingType = gradingTypes.get(task.mode);
  check(
    gradingType &&
      [task.opens, task.due, due].every(Number.isSafeInteger) &&
      task.opens <= task.due &&
      due >= task.due,
  );
  return { task, due, gradingType, target, state: row.state };
}

// Supply only the authorized, pinned server catalog for this course revision.
// Copy the returned fields onto the new server attempt before saving state.
export async function beginAssignedExam(tx: Tx, user: Principal, ref: Ref, catalog: readonly CatalogForm[]) {
  const { task, due, gradingType, target, state } = await context(tx, user, ref);
  const form = catalog.find((f) => f.id === target.id);
  const started = Date.now();
  check(
    !task.archived &&
      !state.active &&
      form &&
      form.passingPercent === 75 &&
      form.items.length &&
      Number.isSafeInteger(form.minutes) &&
      form.minutes > 0 &&
      started >= task.opens &&
      started <= due,
  );
  const deadline = started + form.minutes * 60000;
  check(Number.isSafeInteger(deadline));
  const id = randomUUID();
  await tx.query(
    `INSERT INTO assignment_exams
 (attempt_id,owner_id,learner_id,assignment_id,assignment_version,course_version,form,grading_type,started,due_at_start,deadline,total)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      id,
      ref.ownerId,
      user.userId,
      task.id,
      task.assignmentVersion,
      target.version,
      target.id,
      gradingType,
      started,
      due,
      deadline,
      form.items.length,
    ],
  );
  return {
    id,
    started,
    deadline,
    form: target.id,
    assignmentId: task.id,
    assignmentVersion: task.assignmentVersion,
  };
}

// Invoke after saving the certification engine's result, before COMMIT.
// The immutable completion doubles as the transactional outbox payload.
export async function finishAssignedExam(tx: Tx, user: Principal, ref: Ref, attemptId: string) {
  const { task, due, gradingType, target, state } = await context(tx, user, ref);
  const { rows } = await tx.query<{
    started: string;
    deadline: string;
    total: number;
    completion: unknown;
    due_at_start: string;
  }>(
    `SELECT started,deadline,total,completion,due_at_start FROM assignment_exams WHERE attempt_id=$1 AND owner_id=$2
 AND learner_id=$3 AND assignment_id=$4 AND assignment_version=$5 AND course_version=$6 AND form=$7 AND grading_type=$8 FOR UPDATE`,
    [
      attemptId,
      ref.ownerId,
      user.userId,
      task.id,
      task.assignmentVersion,
      target.version,
      target.id,
      gradingType,
    ],
  );
  const binding = rows[0];
  check(binding);
  if (binding.completion) return binding.completion;
  const h = state.history?.find((r) => r.id === attemptId);
  check(
    h &&
      h.assignmentId === task.id &&
      h.assignmentVersion === task.assignmentVersion &&
      h.form === target.id &&
      h.started === Number(binding.started) &&
      h.deadline === Number(binding.deadline) &&
      h.ids.length === binding.total &&
      Number.isSafeInteger(h.points) &&
      h.points >= 0 &&
      h.points <= binding.total &&
      Number.isSafeInteger(h.ended) &&
      h.ended >= h.started &&
      h.ended <= Date.now() &&
      (h.expired === true ? h.ended === h.deadline : h.expired === false && h.ended < h.deadline),
  );
  const passed = 100 * h.points >= 75 * binding.total;
  const eligible = !task.archived && h.ended <= due && due >= Number(binding.due_at_start);
  const event = {
    schemaVersion: 1,
    type: 'certification.exam.completed',
    eventId: randomUUID(),
    assignmentId: task.id,
    assignmentVersion: task.assignmentVersion,
    learnerId: user.userId,
    target: { version: target.version, kind: target.kind, id: target.id },
    completedAt: h.ended,
    attemptId,
    score: h.points,
    total: binding.total,
    expired: h.expired,
    passed,
    gradingType,
    due,
    eligible,
    automaticCredit: eligible && passed && gradingType === 'FULLY_AUTOMATED',
  };
  await tx.query('UPDATE assignment_exams SET completion=$2::jsonb WHERE attempt_id=$1', [
    attemptId,
    JSON.stringify(event),
  ]);
  return event;
}
