import { it, expect } from 'vitest';
import { summary, weak, type Snapshot } from '../src/certification/shared';
import { hrefFor, parseRoute } from '../src/lib/router';

it('combines submitted exam items and graded practice only, weighted per question', () => {
  const state: Snapshot['state'] = {
    completed: [],
    attempts: [
      {
        id: 'a',
        form: 'E1',
        started: 1,
        deadline: 10,
        ended: 9,
        index: 0,
        flags: [],
        ids: [],
        answers: {},
        result: { passed: false, points: 1, domains: {}, objectives: { '6b': { right: 1, total: 2 } } },
      },
      {
        id: 'b',
        form: 'practice',
        started: 10,
        ended: 11,
        index: 0,
        flags: [],
        ids: [],
        answers: {},
        result: { passed: false, points: 0, domains: {}, objectives: { '6b': { right: 0, total: 5 } } },
      },
    ],
    revision: 3,
    bookmarks: [],
    checks: [],
    wrong: [],
    interviews: {},
    activity: [],
    practice: { '1a': { right: 4, total: 5 }, '6b': { right: 0, total: 5 }, '6c': { right: 1, total: 1 } },
  };
  const result = summary(state);
  expect(result.domains['6']).toEqual({ right: 2, total: 8 });
  expect(weak(result.objectives, 80)).toEqual(['6b']);
  expect(weak(result.domains, 80)).toEqual(['6']);
  expect(weak({}, 80)).toEqual([]);
});
it('keeps the track route and supports deep links to a certification lesson', () => {
  expect(parseRoute('#/tracks/terraform')).toEqual({ name: 'track', trackId: 'terraform' });
  expect(parseRoute(hrefFor({ name: 'certification' }) + '?view=1&id=U6b')).toEqual({
    name: 'certification',
  });
});
