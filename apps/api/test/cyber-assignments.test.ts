import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';
import { expect, it, vi } from 'vitest';
import { act, catalogGradingMode, edit, gradingTypes, summary } from '../src/assignments.js';
import { checkId } from '@jumptotech/verifier';
import curriculumReceipts from '../src/cyberCurriculum020Receipts.json' with { type: 'json' };
import { captureEvidence, rubricFor, reviewEvidence, technicalRubric } from '../src/assignmentEvidence.js';

it('matches all 60 assignment rules and keeps 58 submissions pending until approval', async () => {
  const root = new URL('../../../', import.meta.url);
  const registry = await realCatalog();
  expect(registry.loadErrors).toEqual([]);
  const inventory = JSON.parse(readFileSync(new URL('docs/cybersecurity-expansion/assignment-inventory.json', root), 'utf8'));
  const ids = registry.list().filter((l) => l.track === 'cybersecurity').map((l) => l.id).sort();
  expect(ids).toHaveLength(60);
  expect(inventory.labs.map((l: {lab_id: string}) => l.lab_id)).toEqual(ids);
  const auto = new Set(ids.filter((id) => rubricFor(registry.get(id))));
  const grading = new Map(ids.map((id) => [id, catalogGradingMode(registry.get(id), auto.has(id))]));
  expect([...auto]).toEqual(['CYB-007', 'CYB-012']);
  let pending = 0;
  for (const row of inventory.labs) {
    const id = row.lab_id;
    const lab = registry.get(id);
    const checks = lab.requirements.map((r, i) => ({ id: checkId(r, i), status: 'pass' }));
    const query = vi.fn();
    const capture = (definition: typeof lab, results: typeof checks) =>
      captureEvidence({ query } as unknown as Parameters<typeof captureEvidence>[0], definition, 'attempt', 'session', results);
    const edited = { ...lab, title: lab.title + ' changed' };
    expect(technicalRubric(edited)).not.toBe(technicalRubric(lab));
    if (auto.has(id)) await capture(edited, checks);
    await capture(lab, [{ id: 'wrong', status: 'pass' }, ...checks.slice(1)]);
    await capture(lab, checks.slice(1));
    for (const status of ['skipped', 'fail']) await capture(lab, [{ ...checks[0]!, status }, ...checks.slice(1)]);
    expect(query).not.toHaveBeenCalled();
    await capture(lab, checks);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]![1]).toEqual(['attempt', technicalRubric(lab), id, 'session']);
    expect(!!rubricFor(lab)).toBe(row.automatic_final_credit);
    const book: Parameters<typeof edit>[0] = { tasks: [], groups: [], revision: 0 };
    const save = (gradingType?: string) => edit(book, {
      action: 'save', title: id, instructions: '', labs: [id], groups: [], students: ['student'],
      gradingType, pass: 80, limit: 0, opens: 1, due: 100,
    }, ['student'], ids, 1, auto, grading);
    if (!auto.has(id)) expect(() => save('FULLY_AUTOMATED')).toThrow();
    if (grading.get(id) === 'instructor_review') expect(() => save('HYBRID')).toThrow(/instructor-only/);
    save();
    const task = book.tasks[0]!;
    expect(gradingTypes.get(task.mode)).toBe(row.grading_classification);
    edit(book, { action: 'publish', id: task.id }, ['student'], ids, 2, auto, grading);
    const work = task.work[0]!;
    act(task, work, { action: 'start', version: 0 }, false, 3, [], true, auto);
    act(task, work, { action: 'submit', version: 1 }, false, 4, [id], true, auto);
    expect(summary(task, work, 5)).toMatchObject({
      pending: row.instructor_review_required, complete: row.automatic_final_credit,
    });
    if (summary(task, work, 5).pending) {
      pending++;
      act(task, work, { action: 'approve', version: 2, score: 90, text: 'Reviewed' }, true, 6, [id], true, auto);
      expect(summary(task, work, 7)).toMatchObject({ complete: true, pending: false, score: 90 });
    }
  }
  expect(pending).toBe(58);
}, 30000);

it('revalidates mixed drafts at publication and requires both manifest and rubric for automation', async () => {
  const registry = await realCatalog();
  const reviewed = registry.get('CYB-007');
  expect(catalogGradingMode(reviewed, false)).toBe('hybrid');
  expect(catalogGradingMode({ ...reviewed, grading_mode: 'hybrid' }, true)).toBe('hybrid');
  const labs = ['CYB-007', 'CYB-005'];
  const auto = new Set(['CYB-007']);
  const book: Parameters<typeof edit>[0] = { tasks: [], groups: [], revision: 0 };
  const grading = new Map<string, ReturnType<typeof catalogGradingMode>>([
    ['CYB-007', 'automatic'], ['CYB-005', 'hybrid'],
  ]);
  edit(book, {
    action: 'save', title: 'Mixed', instructions: '', labs, groups: [], students: ['student'],
    pass: 80, limit: 0, opens: 1, due: 100,
  }, ['student'], labs, 1, auto, grading);
  const task = book.tasks[0]!;
  expect(task.mode).toBe('Hybrid');
  grading.set('CYB-005', 'instructor_review');
  expect(() => edit(book, { action: 'publish', id: task.id }, ['student'], labs, 2, auto, grading))
    .toThrow(/instructor-only/);
  expect(task.published).toBe(false);
  expect(task.work).toEqual([]);
});

it('scopes citation comparisons to the correct verified extract without grading prose', async () => {
  const registry = await realCatalog();
  for (let i = 21; i <= 59; i++) {
    const id = 'CYB-0' + i;
    const lab = registry.get(id);
    const selection = lab.requirements.find(r => r.type === 'file_content' && r.comparison === 'record_lines');
    if (selection?.type !== 'file_content' || !selection.equals) throw Error(id);
    const ids = selection.equals.trim().split('\n').map(line => line.split(' ')[0]!).reverse();
    const line = id + ': ' + ids.join(', ');
    const status = (note: string) => reviewEvidence(lab, note) as { citations: string };
    expect(status('Other text\r\n' + line).citations).toBe('match');
    expect(status('CYB-000: ' + ids.join(',')).citations).toBe('missing');
    for (const bad of [line + ',extra', line + ',' + ids[0], line + '\n' + line, id + ': ' + ids.slice(1).join(',')])
      expect(status(bad).citations).toBe('review');
  }
});

it('preserves all 58 baseline receipts for exact editorial-only definitions', async () => {
  const registry = await realCatalog();
  const pins: Readonly<Record<string, string>> = curriculumReceipts;
  const labs = registry.all().filter(lab => lab.track === 'cybersecurity' && lab.grading_mode !== 'automatic');
  expect(labs).toHaveLength(58);
  expect(Object.keys(pins)).toHaveLength(58);
  for (const lab of labs) {
    const { directory, sourcePath, grading_mode, ...definition } = lab;
    const digest = createHash('sha256').update('technical-only/v1/').update(JSON.stringify(definition)).digest('hex');
    const baselineReceipt = pins[digest];
    expect(baselineReceipt, lab.id).toMatch(/^[a-f0-9]{64}$/);
    expect(technicalRubric(lab), lab.id).toBe(baselineReceipt);
    expect(technicalRubric({ ...lab, requirements: lab.requirements.slice(1) }), lab.id).not.toBe(baselineReceipt);
    expect(rubricFor(lab), lab.id).toBeUndefined();
  }
});

it('re-reviewed CYB-007 pin: automatic credit for correct, never for incorrect/partial/empty (JTT-CYBERSECURITY-CYB007-FIX-024)', async () => {
  const registry = await realCatalog();
  const lab = registry.get('CYB-007');
  const rubric = rubricFor(lab);
  expect(rubric, 'CYB-007 must still be a recognized reviewed pin after the strengthened check').toBeTruthy();
  const correct = lab.requirements.map((r, i) => ({ id: checkId(r, i), status: 'pass' }));

  const attempt = async (checks: typeof correct) => {
    const query = vi.fn();
    await captureEvidence({ query } as unknown as Parameters<typeof captureEvidence>[0], lab, 'attempt', 'session', checks);
    return query;
  };

  // correct: every check present and passing -> evidence captured with the reviewed rubric
  const correctQuery = await attempt(correct);
  expect(correctQuery).toHaveBeenCalledTimes(1);
  expect(correctQuery.mock.calls[0]![1]).toEqual(['attempt', rubric, 'CYB-007', 'session']);

  // incorrect: a wrong check id in place of a real one -> rejected before any write
  expect(await attempt([{ id: 'wrong', status: 'pass' }, ...correct.slice(1)])).not.toHaveBeenCalled();

  // partial: fewer checks than the lab requires -> rejected (length mismatch)
  expect(await attempt(correct.slice(1))).not.toHaveBeenCalled();

  // empty: no submitted checks at all -> rejected
  expect(await attempt([])).not.toHaveBeenCalled();

  // a single failed or skipped check among otherwise-correct ones -> rejected
  for (const status of ['fail', 'skipped']) {
    expect(await attempt([{ ...correct[0]!, status }, ...correct.slice(1)])).not.toHaveBeenCalled();
  }

  // the pin is content-addressed: any edit to the reviewed CYB-007 definition invalidates it again
  expect(rubricFor({ ...lab, title: lab.title + ' edited' })).toBeUndefined();
});
