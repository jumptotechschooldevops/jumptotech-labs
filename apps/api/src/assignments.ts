import { DEFAULT_TERRAFORM_ROLLOUT } from './access/terraform-rollout.js';
import { materialsEnabled } from './cyberMaterials.js';
import { randomUUID, createHash } from 'node:crypto';
import { reviewEvidence, rubricFor, technicalRubric } from './assignmentEvidence.js';
import { authorize } from './auth/policy.js';
import { Router } from 'express';
import { studentIdForUser, type PostgresDatabase } from '@jumptotech/progress';
import type { LabRegistry, SessionManager } from '@jumptotech/lab-orchestrator';
import type { AccessControl } from './access/entitlements.js';
import { asyncRoute, sendError, sendOk } from './http.js';
import { labStartability } from './routes/learning-paths.js';

type Group = { id: string; name: string; members: string[]; archived: boolean };
type Event = {
  verified?: boolean;
  technical?: ReturnType<typeof reviewEvidence>[];
  kind: string;
  time: number;
  text: string;
  score?: number;
  passed?: string[];
  reason?: string;
};
type Work = {
  student: string;
  batches?: string[];
  started?: number;
  extension?: number;
  history: Event[];
  version: number;
};
type Task = {
  optional?: boolean;
  zone?: string;
  id: string;
  title: string;
  instructions: string;
  labs: string[];
  mode: string;
  pass: number;
  limit: number;
  late: boolean;
  prior: boolean;
  due: number;
  opens: number;
  groups: string[];
  students: string[];
  published: boolean;
  archived: boolean;
  work: Work[];
};
type Book = { groups: Group[]; tasks: Task[]; revision: number };
type Directory = { id: string; name: string; active: boolean };
type Input = Record<string, unknown>;
function valid(ok: unknown, message = 'Check the supplied values.'): asserts ok {
  if (!ok) throw new Invalid(message);
}
class Invalid extends Error {}
function line(value: unknown, max = 140, min = 1) {
  valid(
    typeof value === 'string' && value.trim().length >= min && value.length <= max && !value.includes('\0'),
  );
  return value.trim();
}
function numberIn(n: unknown, min: number, max = Number.MAX_SAFE_INTEGER) {
  valid(typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max);
  return n;
}
function list(v: unknown, allowed: string[]) {
  valid(Array.isArray(v) && v.length <= 500 && v.every((x) => allowed.includes(x)));
  return [...new Set<string>(v)];
}
export const assignmentKey = (id: string) =>
  createHash('sha256')
    .update('assignment:' + id)
    .digest('hex');
// Expand only after verifying that PASS covers the complete exercise.
const trusted = new Set(['LINUX-001', 'LINUX-002', 'LINUX-003']);
type GradingMode = 'automatic' | 'hybrid' | 'instructor_review';

export function catalogGradingMode(
  lab: ReturnType<LabRegistry['get']>,
  approvedForAutomatic: boolean,
): GradingMode {
  // Older private catalogs defaulted these worksheets to automatic in the parser.
  const legacyWorksheet = lab.grading_mode === 'automatic' && ['CYB-005', 'CYB-060'].includes(lab.id);
  if (lab.grading_mode === 'instructor_review' || legacyWorksheet) return 'instructor_review';
  return lab.grading_mode === 'automatic' && approvedForAutomatic ? 'automatic' : 'hybrid';
}

function checkGradingMode(
  mode: string,
  labs: string[],
  automatic: ReadonlySet<string>,
  grading: ReadonlyMap<string, GradingMode>,
  automaticError = 'Select Hybrid or Instructor for review-only labs.',
) {
  valid(['Automatic', 'Hybrid', 'Instructor'].includes(mode));
  valid(
    mode === 'Instructor' || labs.every((id) => grading.get(id) !== 'instructor_review'),
    'Select Instructor for labs that require instructor-only grading.',
  );
  valid(
    mode !== 'Automatic' || labs.every((id) => automatic.has(id)),
    automaticError,
  );
}

export const gradingTypes = new Map([
  ['Automatic', 'FULLY_AUTOMATED'],
  ['Hybrid', 'HYBRID'],
  ['Instructor', 'INSTRUCTOR_REVIEW_REQUIRED'],
]);
export function summary(t: Task, w: Work, now: number) {
  const due = w.extension ?? t.due;
  const attempts = w.history.filter((e) => e.kind === 'submit');
  const last = attempts.at(-1);
  const grade = w.history.findLast((e) => ['approve', 'override', 'revision', 'submit'].includes(e.kind));
  const score = grade?.kind === 'submit' && t.mode === 'Instructor' ? undefined : grade?.score;
  const complete =
    grade?.kind === 'approve' ||
    ((grade?.kind === 'override' ||
      (grade?.kind === 'submit' &&
        t.mode === 'Automatic' &&
        (grade.verified === true || t.labs.every((l) => trusted.has(l))))) &&
      (score ?? 0) >= t.pass);
  const pending = grade?.kind === 'submit' && t.mode !== 'Automatic';
  const overdue = now > due && !complete && !pending && !t.optional;
  const status = complete
    ? 'Completed'
    : pending
      ? 'Submitted'
      : grade?.kind === 'revision'
        ? 'Needs Revision'
        : grade
          ? 'Graded'
          : now < t.opens
            ? 'Upcoming'
            : overdue
              ? 'Overdue'
              : w.started
                ? 'In Progress'
                : 'Assigned';
  const retryGranted = grade?.kind === 'revision';
  const available =
    !t.archived &&
    now >= t.opens &&
    !complete &&
    !pending &&
    (now <= due || t.late) &&
    (retryGranted || !t.limit || attempts.length < t.limit);
  return {
    due,
    attempts: attempts.length,
    submitted: last?.time,
    score,
    complete,
    pending,
    overdue,
    status,
    available,
  };
}
export function edit(
  book: Book,
  c: Input,
  students: string[],
  catalog: string[],
  now: number,
  automatic: ReadonlySet<string> = trusted,
  grading: ReadonlyMap<string, GradingMode> = new Map(),
) {
  const { action, id } = c;
  if (action === 'group' || action === 'archiveGroup') {
    const g = book.groups.find((x) => x.id === id);
    valid((id === undefined || g) && !g?.archived);
    if (action === 'archiveGroup') {
      valid(g);
      g.archived = true;
      return;
    }
    const value = {
      id: g?.id ?? randomUUID(),
      name: line(c.name),
      members: list(c.members, students),
      archived: false,
    };
    if (g) Object.assign(g, value);
    else book.groups.push(value);
    return;
  }
  const t = book.tasks.find((x) => x.id === id);
  if (action === 'save') {
    valid(id === undefined || (t && !t.published && !t.archived));
    const labs = list(c.labs, catalog);
    const type = c.gradingType === undefined ? undefined : line(c.gradingType);
    const mapped = [...gradingTypes].find(([, value]) => value === type)?.[0];
    valid(type === undefined || (mapped && (c.mode === undefined || c.mode === mapped)));
    valid(c.certificationTarget === undefined);
    valid(labs.length);
    const recommended =
      labs.some((id) => grading.get(id) === 'instructor_review') ? 'Instructor'
        : labs.some((id) => grading.has(id)) && labs.every((id) => automatic.has(id)) ? 'Automatic'
        : 'Hybrid';
    const mode = line(mapped ?? (c.mode === undefined ? recommended : c.mode));
    checkGradingMode(mode, labs, automatic, grading);
    const zone = c.zone ?? 'America/Chicago';
    valid(
      typeof zone === 'string' &&
        ['America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/New_York', 'UTC'].includes(
          zone,
        ),
    );
    valid(c.optional === undefined || typeof c.optional === 'boolean');
    const draft: Task = {
      zone,
      optional: c.optional === true,
      id: t?.id ?? randomUUID(),
      title: line(c.title),
      instructions: line(c.instructions, 4000, 0),
      labs,
      mode,
      pass: numberIn(c.pass, 1, 100),
      limit: numberIn(c.limit, 0, 1000),
      late: c.late === true,
      prior: c.prior === true,
      due: numberIn(c.due, 1, 8640000000000000),
      opens: numberIn(c.opens, 0, 8640000000000000),
      groups: list(
        c.groups,
        book.groups.filter((g) => !g.archived).map((g) => g.id),
      ),
      students: list(c.students, students),
      published: false,
      archived: false,
      work: [],
    };
    valid(draft.due > draft.opens, 'Deadline must follow release.');
    if (t) Object.assign(t, draft);
    else book.tasks.push(draft);
    return;
  }
  valid(t && !t.archived);
  if (action === 'archive') {
    t.archived = true;
    return;
  }
  valid(action === 'publish' && !t.published && t.labs.every((l) => catalog.includes(l)));
  checkGradingMode(t.mode, t.labs, automatic, grading, 'Review the grading mode before publishing.');
  t.opens = Math.max(now, t.opens);
  valid(t.due > t.opens, 'Update the deadline before publishing.');
  const audience = new Set(t.students);
  for (const id of t.groups) {
    const group = book.groups.find((g) => g.id === id && !g.archived);
    valid(group, 'Update the selected batches.');
    group.members.forEach((s) => audience.add(s));
  }
  valid(
    audience.size && [...audience].every((s) => students.includes(s)),
    'Select at least one current student.',
  );
  t.work = [...audience].map((student) => ({
    student,
    batches: book.groups
      .filter((g) => t.groups.includes(g.id) && g.members.includes(student))
      .map((g) => g.name),
    version: 0,
    history: [],
  }));
  t.published = true;
}
export function act(
  t: Task,
  w: Work,
  c: Input,
  staff: boolean,
  now: number,
  passed: string[],
  eligible: boolean,
  automatic: ReadonlySet<string> = trusted,
) {
  const s = summary(t, w, now);
  const cyber = t.labs.some((id) => id.startsWith('CYB-'));
  valid(!t.archived && t.published && c.version === w.version, 'This record changed. Refresh to continue.');
  const kind = line(c.action);
  if (staff) {
    if (kind === 'extend') w.extension = numberIn(c.due, Math.max(now, s.due) + 1, 8640000000000000);
    else {
      valid(s.attempts && ['revision', 'feedback', 'approve', 'override'].includes(kind));
      const text = line(c.text, 2000, kind === 'feedback' || kind === 'revision' ? 1 : 0);
      const event: Event = { kind, time: now, text };
      if (kind === 'revision')
        valid(now <= s.due || t.late, 'Extend the deadline before requesting a revision.');
      if (kind === 'override') {
        valid(eligible, 'Lab access required.');
        if (cyber && t.mode !== 'Automatic') {
          const decision = w.history.findLast((e) => e.kind === 'submit' || e.kind === 'approve' || e.kind === 'revision');
          valid(decision?.kind === 'approve', 'Approve the reviewed submission before correcting its grade.');
        }
        event.reason = line(c.reason, 500);
        event.score = numberIn(c.score, 0, 100);
      }
      if (kind === 'approve') {
        valid(s.pending && eligible, 'Approval requires a pending submission and lab access.');
        if (cyber) {
          const submitted = w.history.findLast((e) => e.kind === 'submit')?.passed;
          valid(t.labs.every((id) => submitted?.includes(id)), 'Request revision for missing technical passes.');
        }
        event.score = numberIn(c.score, t.pass, 100);
      }
      w.history.push(event);
    }
  } else {
    valid(s.available && eligible, 'Check your lab access, deadline and submission limit.');
    if (kind === 'start') {
      valid(!w.started);
      w.started = now;
    } else {
      valid(kind === 'submit' && w.started && c.score === undefined);
      const eligibleRubric = t.labs.every((id) => automatic.has(id));
      // A low threshold must never award a missing cybersecurity control.
      const verified = t.mode === 'Automatic' && eligibleRubric && (!cyber || t.labs.every((id) => passed.includes(id)));
      valid(t.mode !== 'Automatic' || eligibleRubric, 'The grading rubric changed. Contact the instructor.');
      // Keep partial progress visible through passed, without awarding automatic points.
      const score = cyber && t.mode === 'Automatic' && !verified
        ? 0
        : Math.floor((100 * passed.length) / t.labs.length);
      w.history.push({
        kind,
        time: now,
        text: line(c.text ?? '', 4000, 0),
        passed,
        verified,
        score: t.mode === 'Instructor' ? undefined : score,
      });
    }
  }
  w.version++;
}

export function assignmentRouter(
  db: PostgresDatabase,
  access: AccessControl,
  registry: LabRegistry,
  sessions: SessionManager,
  paused: boolean,
  terraformRollout = DEFAULT_TERRAFORM_ROLLOUT,
) {
  const router = Router();
  // Exact lookup only. Never ship the directory's email addresses or put them in URLs.
  router.post(
    '/students/search',
    asyncRoute(async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      const user = req.user;
      if (!user || user.source !== 'oidc' || !authorize(user, 'assignments:manage').allowed)
        return sendError(res, 403, { code: 'DENIED', message: 'Instructor access required.' });
      const email = req.body?.email;
      if (
        !req.is('application/json') ||
        typeof email !== 'string' ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+$/.test(email.trim())
      )
        return sendError(res, 400, { code: 'INVALID_EMAIL', message: 'Enter a complete email address.' });
      const { rows } = await db.query<{ id: string }>(
        "SELECT user_id::text id FROM users WHERE issuer=$1 AND role='STUDENT' AND lower(email)=lower($2)",
        [user.issuer, email.trim()],
      );
      sendOk(res, { ids: rows.map((r) => assignmentKey(r.id)) });
    }),
  );
  const handler = asyncRoute(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const user = req.user;
    if (!user || user.source !== 'oidc' || !['ADMIN', 'INSTRUCTOR', 'STUDENT'].includes(user.role))
      return sendError(res, 403, { code: 'DENIED', message: 'Sign in with your school account.' });
    const staff = authorize(user, 'assignments:manage').allowed,
      self = assignmentKey(user.userId);
    const write = req.method === 'POST';
    try {
      const c: Input = write ? req.body : {};
      valid(!write || (req.is('application/json') && c && typeof c === 'object' && !Array.isArray(c)));
      if (write) {
        valid(typeof c.action === 'string');
        if (c.id !== undefined) line(c.id, 64);
        if (c.student !== undefined) line(c.student, 64);
        if (!staff)
          valid(['start', 'submit'].includes(c.action) && c.student === undefined && c.score === undefined);
      }
      const automatic = new Set(trusted);
      const gradingModes = new Map<string, GradingMode>();
      const rubrics = new Map<string, string>();
      const labs = registry
        .list()
        .filter((l) => l.id !== 'TF-014')
        .map(({ id, title, track, provider, topicTitle }) => {
          if (track === 'cybersecurity') {
            const lab = registry.get(id);
            const receipt = technicalRubric(lab);
            if (receipt) rubrics.set(id, receipt);
            const mode = catalogGradingMode(lab, !!rubricFor(lab));
            gradingModes.set(id, mode);
            if (mode === 'automatic') automatic.add(id);
          }
          const gradingMode = gradingModes.get(id) ?? (automatic.has(id) ? 'automatic' : 'hybrid');
          const grading = automatic.has(id)
            ? 'Automatic'
            : gradingMode === 'instructor_review'
              ? 'Instructor'
              : 'Partial';
          return {
            id,
            title,
            track,
            provider,
            topic: topicTitle,
            auto: automatic.has(id),
            grading,
            gradingMode,
            gradingType: gradingTypes.get(grading === 'Partial' ? 'Hybrid' : grading),
          };
        });
      // Historical imports may carry a valid ID from a different track.
      // Only evidence matching the current catalog can enter a submission.
      const tracks = new Map(labs.map((lab) => [lab.id, lab.track]));
      const ready = staff || paused ? () => false : await labStartability(sessions).catch(() => () => false);
      const result = await db.transaction(async (tx) => {
        const people = staff
          ? (
              await tx.query<{ id: string; name: string; active: boolean }>(
                "SELECT user_id::text id, display_name name, updated_at >= now()-interval '30 days' active FROM users WHERE role='STUDENT' AND issuer=$1",
                [user.issuer],
              )
            ).rows
          : [{ id: user.userId, name: 'Me', active: true }];
        const ids = new Map(people.map((p) => [assignmentKey(p.id), p.id]));
        const students: Directory[] = people.map((p) => ({
          id: assignmentKey(p.id),
          name: p.name || 'Learner ' + assignmentKey(p.id).slice(0, 6),
          active: p.active,
        }));
        if (staff && write)
          await tx.query(
            'INSERT INTO assignment_books(owner_id,book) VALUES($1,\'{"tasks":[],"groups":[],"revision":0}\') ON CONFLICT DO NOTHING',
            [user.userId],
          );
        const books = (
          await tx.query<{ owner_id: string; book: Book }>(
            'SELECT owner_id,book FROM assignment_books WHERE ' +
              (staff ? 'owner_id=$1' : 'recipients @> ARRAY[$1::text]') +
              ' ORDER BY owner_id' +
              (write ? ' FOR UPDATE' : ''),
            [staff ? user.userId : self],
          )
        ).rows;
        const now = Date.now();
        const own = books[0]?.book;
        const structural =
          staff &&
          write &&
          ['group', 'archiveGroup', 'save', 'archive', 'publish'].includes(String(c.action));
        let changed: (typeof books)[number] | undefined;
        if (structural) {
          valid(own && c.revision === own.revision, 'Refresh before editing this class.');
          edit(
            own,
            c,
            [...ids.keys()],
            labs.map((l) => l.id),
            now,
            automatic,
            gradingModes,
          );
          own.revision++;
          changed = books[0];
        }
        const tasks = [];
        const progress = new Map<string, Map<string, number[]>>();
        const audienceIds = new Set(
          books
            .flatMap((r) => r.book.tasks.flatMap((t) => t.work.map((w) => ids.get(w.student))))
            .filter((uid): uid is string => !!uid),
        );
        // Access is track-scoped. Use the same connection as the book lock,
        // including when the entire pool is occupied by concurrent readers.
        // Assignments span every track (terraform, cybersecurity, generic), so
        // batch one allowedWithin() call per distinct track rather than hardcoding one.
        const permittedByTrack = new Map<string, Set<string>>();
        for (const track of new Set(tracks.values())) {
          permittedByTrack.set(track, await access.allowedWithin(tx, audienceIds, track));
        }
        if (audienceIds.size) {
          const evidence = await tx.query<{
            student_id: string;
            lab_id: string;
            track: string;
            rubric: string | null;
            completed: Date;
          }>(
            "SELECT student_id,lab_id,track,rubric,completed_at completed FROM lab_attempts LEFT JOIN assignment_evidence USING(attempt_id) WHERE student_id=ANY($1::text[]) AND status='PASSED' AND check_count>0 AND session_id IS NOT NULL AND completed_at <= $2 AND lab_id=ANY($3::text[])",
            [[...audienceIds].map(studentIdForUser), new Date(now), [...tracks.keys()]],
          );
          for (const r of evidence.rows) {
            if (tracks.get(r.lab_id) !== r.track) continue;
            const expected = rubrics.get(r.lab_id);
            if (r.track === 'cybersecurity' && (!expected || r.rubric !== expected)) continue;
            if (!progress.has(r.student_id)) progress.set(r.student_id, new Map());
            const byLab = progress.get(r.student_id)!;
            if (!byLab.has(r.lab_id)) byLab.set(r.lab_id, []);
            byLab.get(r.lab_id)!.push(r.completed.getTime());
          }
        }
        const used = new Set<string>();
        for (const row of books)
          for (const t of row.book.tasks) {
            // Exam targets must never pass through lab submission or empty-array grading.
            if (!t.labs.length || 'certificationTarget' in t) continue;
            const work = [];
            for (const w of t.work) {
              if (!staff && w.student !== self) continue;
              if (!staff && t.archived && !w.history.length) continue;
              const uid = ids.get(w.student);
              const selected = t.labs.map((id) => labs.find((l) => l.id === id));
              const allowed = selected.map(
                (l) => !!uid && !!l && (permittedByTrack.get(l.track)?.has(uid) ?? false),
              );
              const eligible = allowed.every(Boolean);
              const records = uid ? progress.get(studentIdForUser(uid)) : undefined;
              const passed =
                now < t.opens
                  ? []
                  : t.labs.filter(
                      (id, i) =>
                        allowed[i] &&
                        records
                          ?.get(id)
                          ?.some(
                            (time) =>
                              (t.prior || time > t.opens) && (t.late || time <= (w.extension ?? t.due)),
                          ),
                    );
              if (write && !structural && t.id === c.id && (!staff || w.student === c.student)) {
                if (!staff && c.action === 'start' && !w.started) {
                  valid(selected.every((lab) => lab !== undefined && terraformRollout.permits(lab, uid)));
                }
                act(t, w, c, staff, now, passed, eligible, automatic);
                const latest = w.history.at(-1);
                if (!staff && c.action === 'submit' && latest?.kind === 'submit') {
                  const evidence = passed.filter(id => rubrics.has(id));
                  if (evidence.length) latest.technical = evidence.map(id => reviewEvidence(registry.get(id), latest.text));
                }
                changed = row;
              }
              const state = summary(t, w, now);
              // Staff actions and passes predating publication are not learner activity.
              let lastActivity = Math.max(w.started ?? 0, state.submitted ?? 0);
              for (const id of passed)
                for (const time of records?.get(id) ?? [])
                  if (time > t.opens && (t.late || time <= state.due))
                    lastActivity = Math.max(lastActivity, time);
              const links = t.labs.filter(
                (_id, i) => {
                  const lab = selected[i];
                  return allowed[i] && lab !== undefined && ready(lab.provider) && terraformRollout.permits(lab, uid);
                },
              );
              work.push({
                ...w,
                batches: staff ? w.batches : undefined,
                ...state,
                lastActivity: lastActivity || undefined,
                passed,
                eligible,
                links,
                history: w.history.map(({ reason, technical, ...e }) => (staff ? { ...e, reason, technical } : e)),
              });
            }
            if (staff || work.length) {
              t.labs.forEach((id) => used.add(id));
              tasks.push({
                ...t,
                gradingType: gradingTypes.get(t.mode),
                groups: staff ? t.groups : [],
                students: staff ? t.students : [],
                work,
              });
            }
          }
        if (write) {
          valid(changed, 'Assignment unavailable.');
          const taskId = c.id ?? (c.action === 'group' ? own?.groups : own?.tasks)?.at(-1)?.id;
          const gradingMode = ['save', 'publish'].includes(String(c.action))
            ? own?.tasks.find((task) => task.id === taskId)?.mode
            : undefined;
          const audience = [...new Set(changed.book.tasks.flatMap((t) => t.work.map((w) => w.student)))];
          await tx.query('UPDATE assignment_books SET book=$2,recipients=$3 WHERE owner_id=$1', [
            changed.owner_id,
            JSON.stringify(changed.book),
            audience,
          ]);
          await tx.query('INSERT INTO assignment_audit(actor,command) VALUES($1,$2)', [
            user.userId,
            JSON.stringify({
              action: c.action,
              id: taskId,
              mode: gradingMode,
              student: staff ? c.student : self,
              score: ['override', 'approve'].includes(String(c.action)) ? c.score : undefined,
              reason: c.action === 'override' ? c.reason : undefined,
              due: ['save', 'extend'].includes(String(c.action)) ? c.due : undefined,
              revision: changed.book.revision,
            }),
          ]);
        }
        return {
          staff,
          ...(staff && materialsEnabled() ? { cyberMaterials: true } : {}),
          students: staff ? students : [],
          groups: staff ? (own?.groups ?? []) : [],
          revision: staff ? (own?.revision ?? 0) : 0,
          tasks,
          labs: staff ? labs : labs.filter((l) => used.has(l.id)),
          now,
        };
      });
      sendOk(res, result);
    } catch (e) {
      if (e instanceof Invalid)
        return sendError(res, 400, { code: 'INVALID_ASSIGNMENT', message: e.message });
      throw e;
    }
  });
  return router.get('/', handler).post('/', handler);
}
