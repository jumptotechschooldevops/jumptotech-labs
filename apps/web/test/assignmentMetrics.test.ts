import { it, expect } from 'vitest';
import { assignmentMetrics } from '../src/lib/assignmentMetrics';
it('distinguishes manual credit from recorded passes and unique recipients', () => {
  const t = { labs: ['a', 'b'] };
  const w = { student: 'one', complete: true, score: 92, passed: [], pending: false };
  expect(
    assignmentMetrics([
      { t, w },
      { t, w: { ...w, complete: false, pending: true, score: 50, passed: ['a'] } },
    ]),
  ).toEqual({ people: 1, records: 2, done: 1, grade: '92%', graded: 1, average: '25%' });
});
it('reports undefined rates on empty filters', () => {
  expect(assignmentMetrics([])).toMatchObject({ people: 0, records: 0, grade: '—', average: '—' });
});
