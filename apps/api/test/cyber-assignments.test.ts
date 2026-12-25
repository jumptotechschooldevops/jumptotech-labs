import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LabRegistry } from '@jumptotech/lab-orchestrator';
import { expect, it, vi } from 'vitest';
import { act, edit, gradingTypes, summary } from '../src/assignments.js';
import { captureEvidence, rubricFor } from '../src/assignmentEvidence.js';

it('matches all 60 assignment rules and keeps 58 submissions pending until approval', async () => {
  const root = new URL('../../../', import.meta.url);
  const registry = new LabRegistry(fileURLToPath(new URL('labs', root)));
  await registry.load();
  expect(registry.loadErrors).toEqual([]);
  const inventory = JSON.parse(readFileSync(new URL('docs/cybersecurity-expansion/assignment-inventory.json', root), 'utf8'));
  const ids = registry.list().filter((l) => l.track === 'cybersecurity').map((l) => l.id).sort();
  expect(ids).toHaveLength(60);
  expect(inventory.labs.map((l: {lab_id: string}) => l.lab_id)).toEqual(ids);
  const auto = new Set(ids.filter((id) => rubricFor(registry.get(id))));
  expect([...auto]).toEqual(['CYB-007', 'CYB-012']);
  let pending = 0;
  for (const row of inventory.labs) {
    const id = row.lab_id;
    const lab = registry.get(id);
    const checks = lab.requirements.map(() => ({ status: 'pass' }));
    const query = vi.fn();
    const capture = (definition: typeof lab, results: typeof checks) =>
      captureEvidence({ query } as unknown as Parameters<typeof captureEvidence>[0], definition, 'attempt', 'session', results);
    await capture({ ...lab, title: lab.title + ' changed' }, checks);
    await capture(lab, checks.slice(1));
    for (const status of ['skipped', 'fail']) await capture(lab, [{ status }, ...checks.slice(1)]);
    expect(query).not.toHaveBeenCalled();
    await capture(lab, checks);
    expect(query).toHaveBeenCalledTimes(row.automatic_final_credit ? 1 : 0);
    const book: Parameters<typeof edit>[0] = { tasks: [], groups: [], revision: 0 };
    const save = (gradingType: string) => edit(book, {
      action: 'save', title: id, instructions: '', labs: [id], groups: [], students: ['student'],
      gradingType, pass: 80, limit: 0, opens: 1, due: 100,
    }, ['student'], ids, 1, auto);
    if (!auto.has(id)) expect(() => save('FULLY_AUTOMATED')).toThrow(/review-only/);
    save(row.grading_classification);
    const task = book.tasks[0]!;
    expect(gradingTypes.get(task.mode)).toBe(row.grading_classification);
    edit(book, { action: 'publish', id: task.id }, ['student'], ids, 2, auto);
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
