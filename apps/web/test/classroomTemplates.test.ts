import { it, expect } from 'vitest';
import { classroomTemplates } from '../src/lib/classroomTemplates';
import { classroomReport } from '../src/lib/assignmentMetrics';

it('does not materialize missing labs or plans with no verified catalog IDs', () => {
  const ids = Array.from({ length: 60 }, (_, i) => 'CYB-' + String(i + 1).padStart(3, '0'));
  const labs = ids.map((id) => ({ id, track: 'cybersecurity' }));
  expect(classroomTemplates([]).filter((t) => t.available)).toHaveLength(0);
  const plans = classroomTemplates(labs);
  expect(plans).toHaveLength(14);
  expect(plans.filter((p) => p.available)).toHaveLength(13);
  expect(new Set(plans.filter((p) => p.available).flatMap((p) => p.labs))).toEqual(new Set(ids));
  expect(
    classroomTemplates(labs.slice(0, 20))
      .filter((p) => !p.available && p.labs[0]?.startsWith('CYB-'))
      .map((p) => p.title),
  ).toEqual([
    'Windows Security',
    'Identity and Access Management',
    'SIEM and Log Analysis',
    'Incident Response',
    'Identity Governance',
    'Cloud Audit Investigations',
    'Incident Decisions',
    'SOC Shift and Interview Practicum',
    'SOC Analyst Final Assessment',
  ]);
  expect(classroomTemplates(labs.slice(1))[1]?.available).toBe(false);
  expect(classroomTemplates(labs.map((l) => ({ ...l, track: 'wrong' }))).some((p) => p.available)).toBe(
    false,
  );
});

it('groups by publication snapshot, ranks the last submitted evidence and separates UTC weeks', () => {
  const monday = Date.parse('2026-12-21T00:00:00Z');
  const t = { labs: ['a', 'b'] };
  const w = {
    student: 'one',
    batches: ['Batch', 'Batch'],
    passed: ['a', 'b'],
    complete: true,
    pending: false,
    history: [
      { kind: 'submit', time: monday - 1, passed: [] },
      { kind: 'revision', time: monday },
      { kind: 'submit', time: monday + 1, passed: ['a'] },
      { kind: 'approve', time: monday + 2 },
    ],
  };
  const report = classroomReport(
    [
      { t, w },
      { t, w: { ...w, student: 'two', complete: false, history: [] } },
    ],
    [
      { id: 'a', topic: 'Linux' },
      { id: 'b', topic: 'SOC' },
    ],
    monday + 3,
  );
  expect(report.groups).toEqual([['Batch', { total: 2, done: 1 }]]);
  expect(report.gaps).toEqual([['SOC', { missing: 1, total: 1 }]]);
  expect(report.weeks).toEqual([
    { week: '2026-12-21', learners: 1, submissions: 1, revisions: 1, approvals: 1 },
    { week: '2026-12-14', learners: 1, submissions: 1, revisions: 0, approvals: 0 },
  ]);
});
