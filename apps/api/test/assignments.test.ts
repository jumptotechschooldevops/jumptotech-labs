import { it, expect } from 'vitest';
import { act, edit, summary } from '../src/assignments.js';
const labs = ['LINUX-001', 'LINUX-002', 'LINUX-003'];
function fixture(mode = 'Hybrid', limit = 0) {
  const b: Parameters<typeof edit>[0] = { tasks: [], groups: [], revision: 0 };
  const change = (c: Record<string, unknown>) => edit(b, c, ['a', 'b'], labs, 10);
  change({ action: 'group', name: 'Batch', members: ['a'] });
  const draft = {
    action: 'save',
    title: 'Lab',
    instructions: '',
    mode,
    pass: 80,
    limit,
    labs,
    groups: [b.groups[0]!.id],
    students: ['a'],
    due: 100,
    opens: 20,
  };
  change(draft);
  const t = b.tasks[0]!;
  change({ action: 'publish', id: t.id });
  const w = t.work[0]!;
  return { t, w, b, change, draft };
}
it('snapshots deduplicated enrollment and locks published content', () => {
  const { t, b, change, draft } = fixture();
  change({ action: 'group', id: b.groups[0]!.id, name: 'Changed', members: ['b'] });
  expect(t.work.map((w) => w.student)).toEqual(['a']);
  expect(() => change({ ...draft, id: t.id })).toThrow();
});
it('requires review for partial labs and rejects unknown audience IDs', () => {
  const { b, draft, change } = fixture();
  expect(() => edit(b, { ...draft, mode: 'Automatic', labs: ['TF-024'] }, ['a'], ['TF-024'], 1)).toThrow(
    /review/,
  );
  expect(() => change({ ...draft, groups: ['foreign'] })).toThrow();
});
it('enforces release, inclusive due time, extension and late policy', () => {
  const { t, w } = fixture();
  const allowed = (time: number) => summary(t, w, time).available;
  expect([19, 20, 100, 101].map(allowed)).toEqual([false, true, true, false]);
  act(t, w, { action: 'extend', version: 0, due: 110 }, true, 102, [], true);
  expect([110, 111].map(allowed)).toEqual([true, false]);
  t.late = true;
  expect(allowed(120)).toBe(true);
});
it('rejects unauthorized access, client scores and stale requests', () => {
  const { t, w } = fixture();
  const start = { action: 'start', version: 0 };
  expect(() => act(t, w, start, false, 20, [], false)).toThrow();
  act(t, w, start, false, 20, [], true);
  expect(() => act(t, w, { action: 'submit', score: 99, version: 1 }, false, 21, [], true)).toThrow();
  const c = { action: 'submit', version: 1 };
  act(t, w, c, false, 21, [], true);
  expect(() => act(t, w, c, false, 21, [], true)).toThrow();
  expect(w.history).toHaveLength(1);
});
it('does not auto-complete hybrid work and retains revisions', () => {
  const { t, w } = fixture();
  const run = (action: string, staff: boolean) =>
    act(t, w, { action, version: w.version, text: 'Review' }, staff, 21, labs, true);
  run('start', false);
  run('submit', false);
  expect(summary(t, w, 22).pending).toBe(true);
  run('revision', true);
  run('submit', false);
  act(t, w, { action: 'approve', version: w.version, text: 'Good', score: 93 }, true, 22, labs, true);
  expect(summary(t, w, 22)).toMatchObject({ complete: true, score: 93, attempts: 2 });
  expect(w.history).toHaveLength(4);
});
it('enforces automatic threshold and attempts, requires override reasons', () => {
  const { t, w } = fixture('Automatic', 1);
  act(t, w, { action: 'start', version: 0 }, false, 20, [], true);
  act(t, w, { action: 'submit', version: 1 }, false, 21, labs.slice(0, 2), true);
  expect(summary(t, w, 22)).toMatchObject({ available: false, complete: false, score: 66 });
  const c = { action: 'override', score: 90, text: '', version: 2 };
  expect(() => act(t, w, c, true, 23, [], true)).toThrow();
  act(t, w, { ...c, reason: 'Manual review' }, true, 23, [], true);
  expect(summary(t, w, 24).complete).toBe(true);
  expect(w.history[0]?.score).toBe(66);
});
it('allows one instructor-requested revision at the limit', () => {
  const { t, w } = fixture('Instructor', 1);
  act(t, w, { action: 'start', version: 0 }, false, 20, [], true);
  act(t, w, { action: 'submit', version: 1 }, false, 21, labs, true);
  expect(summary(t, w, 22).score).toBeUndefined();
  act(t, w, { action: 'revision', version: 2, text: 'Clarify' }, true, 22, [], true);
  expect(summary(t, w, 23).available).toBe(true);
  act(t, w, { action: 'submit', version: 3 }, false, 23, [], true);
  expect(summary(t, w, 24).available).toBe(false);
});
it('requires an extension for revisions of closed submissions', () => {
  const { t, w } = fixture();
  act(t, w, { action: 'start', version: 0 }, false, 20, [], true);
  act(t, w, { action: 'submit', version: 1 }, false, 90, [], true);
  expect(() => act(t, w, { action: 'revision', version: 2, text: 'Revise' }, true, 101, [], true)).toThrow(
    /Extend/,
  );
});
it('keeps optional practice out of overdue and still enforces its deadline', () => {
  const { t, w } = fixture();
  t.optional = true;
  expect(summary(t, w, 101)).toMatchObject({ overdue: false, available: false });
});

it('revalidates the rubric before publication and submission, preserving frozen grades', () => {
  const { b, draft } = fixture();
  const reviewed = new Set(['CYB-007']);
  const create = { ...draft, groups: [], mode: 'Automatic', labs: ['CYB-007'] };
  edit(b, create, ['a'], create.labs, 10, reviewed);
  const t = b.tasks.at(-1)!;
  const publish = { action: 'publish', id: t.id };
  expect(() => edit(b, publish, ['a'], create.labs, 12)).toThrow(/grading/);
  edit(b, publish, ['a'], create.labs, 12, reviewed);
  const w = t.work[0]!;
  act(t, w, { action: 'start', version: 0 }, false, 20, [], true, reviewed);
  const submit = { action: 'submit', version: 1, verified: true, passed: create.labs };
  expect(() => act(t, w, submit, false, 21, create.labs, true)).toThrow(/rubric/);
  act(t, w, submit, false, 22, [], true, reviewed);
  expect(summary(t, w, 23)).toMatchObject({ score: 0, complete: false });
  act(t, w, { action: 'submit', version: 2 }, false, 24, create.labs, true, reviewed);
  expect(summary(t, w, 25)).toMatchObject({ score: 100, complete: true });
});
it('accepts canonical grading types but rejects incompatible or ambiguous inputs', () => {
  const { change, draft, b } = fixture();
  change({ ...draft, mode: undefined, gradingType: 'INSTRUCTOR_REVIEW_REQUIRED' });
  expect(b.tasks.at(-1)?.mode).toBe('Instructor');
  expect(() => change({ ...draft, gradingType: 'FULLY_AUTOMATED' })).toThrow();
  expect(() => change({ ...draft, gradingType: 'unknown' })).toThrow();
  expect(() => change({ ...draft, certificationTarget: {} })).toThrow();
});

it('retains published grades and original cohort after removal and archival', () => {
  const { t, w, change, b } = fixture('Automatic');
  act(t, w, { action: 'start', version: 0 }, false, 21, [], true);
  act(t, w, { action: 'submit', version: 1 }, false, 22, labs, true);
  const original = structuredClone(w);
  const id = b.groups[0]!.id;
  change({ action: 'group', id, name: 'Renamed', members: ['b'] });
  change({ action: 'archiveGroup', id });
  expect(t.work).toEqual([original]);
  expect(summary(t, w, 200)).toMatchObject({ complete: true, score: 100, submitted: 22 });
  expect(() => change({ action: 'group', id, name: 'Changed', members: [] })).toThrow();
});

it('requires every cybersecurity control even at a low automatic pass threshold', () => {
  const { t, w } = fixture('Automatic');
  t.labs = ['CYB-007', 'CYB-012'];
  t.pass = 50;
  const reviewed = new Set(t.labs);
  act(t, w, { action: 'start', version: 0 }, false, 20, [], true, reviewed);
  act(t, w, { action: 'submit', version: 1 }, false, 21, ['CYB-007'], true, reviewed);
  expect(summary(t, w, 22)).toMatchObject({ complete: false, score: 0 });
  expect(w.history.at(-1)).toMatchObject({ verified: false, passed: ['CYB-007'] });
  act(t, w, { action: 'submit', version: 2 }, false, 23, t.labs, true, reviewed);
  expect(summary(t, w, 24).complete).toBe(true);
});

it.each(['Hybrid', 'Instructor'])('protects %s cybersecurity submission snapshots', (mode) => {
  const { t, w } = fixture(mode);
  t.labs = ['CYB-005', 'CYB-060'];
  const doAction = (action: string, staff: boolean, passed = t.labs) =>
    act(t, w, { action, version: w.version, text: 'Review', ...(staff && { score: 91, reason: 'Correction' }) },
      staff, 21, passed, true);
  doAction('start', false);
  doAction('submit', false, ['CYB-005']);
  expect(() => doAction('approve', true)).toThrow(/missing technical/);
  expect(() => doAction('override', true)).toThrow(/Approve/);
  doAction('revision', true);
  doAction('submit', false);
  doAction('feedback', true);
  expect(summary(t, w, 22)).toMatchObject({ pending: true, complete: false });
  expect(() => doAction('override', true)).toThrow(/Approve/);
  doAction('approve', true);
  expect(summary(t, w, 23)).toMatchObject({ pending: false, complete: true, score: 91 });
});
