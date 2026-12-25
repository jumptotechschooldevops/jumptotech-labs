import { describe, expect, it } from 'vitest';
import { notifications } from '../src/pages/Assignments';

function task(overrides: Record<string, unknown> = {}) {
  return {
    optional: false,
    id: 't1',
    title: 'Assignment',
    instructions: '',
    labs: [],
    mode: 'Automatic',
    pass: 70,
    limit: 0,
    late: false,
    prior: false,
    due: 0,
    opens: 0,
    groups: [],
    students: [],
    archived: false,
    published: true,
    work: [
      {
        student: 's1',
        version: 1,
        attempts: 0,
        status: 'Assigned',
        due: 0,
        available: true,
        eligible: true,
        overdue: false,
        complete: false,
        pending: false,
        passed: [],
        links: [],
        history: [],
      },
    ],
    ...overrides,
  };
}

describe('notifications ordering (PLATFORM-INTEGRATION-004 UX fix #5)', () => {
  it('returns the most recent event first, not the oldest', () => {
    const data = {
      staff: false,
      students: [],
      groups: [],
      now: 10_000_000,
      labs: [],
      revision: 1,
      tasks: [
        task({
          id: 'old-assignment',
          title: 'Old assignment',
          opens: 1_000,
          work: [
            {
              student: 's1',
              version: 1,
              attempts: 1,
              status: 'In Progress',
              due: 2_000,
              available: true,
              eligible: true,
              overdue: false,
              complete: false,
              pending: false,
              passed: [],
              links: [],
              history: [],
            },
          ],
        }),
        task({
          id: 'recent-revision',
          title: 'Recent revision request',
          opens: 1_000,
          work: [
            {
              student: 's1',
              version: 2,
              attempts: 1,
              status: 'Needs Revision',
              due: 2_000,
              available: true,
              eligible: true,
              overdue: false,
              complete: false,
              pending: false,
              passed: [],
              links: [],
              history: [{ kind: 'revision', time: 9_999_000, text: 'add more detail' }],
            },
          ],
        }),
      ],
    };

    const items = notifications(data);
    // The revision request (time 9,999,000) must sort ahead of the old
    // assignment's "Assigned" notice (time 1,000) — newest first.
    const revisionIndex = items.findIndex((n) => n.kind.startsWith('revision'));
    const oldAssignedIndex = items.findIndex((n) => n.assignmentId === 'old-assignment' && n.kind === 'assigned');
    expect(revisionIndex).toBeGreaterThanOrEqual(0);
    expect(oldAssignedIndex).toBeGreaterThanOrEqual(0);
    expect(revisionIndex).toBeLessThan(oldAssignedIndex);
  });
});
