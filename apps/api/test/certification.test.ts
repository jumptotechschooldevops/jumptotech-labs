import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Course, empty, Problem } from '../src/certification/course.js';
import { previewEnabled } from '../src/certification/router.js';
import { loadConfig } from '../src/config.js';
const course = Course.preview();
const bank = JSON.parse(
  readFileSync(new URL('../../../content/terraform-certification/bank.json', import.meta.url), 'utf8'),
) as { id: string; correct: number[]; type: string }[];
const key = (id: string) => bank.find((x) => x.id === id)!.correct;
const start = 1000000;
function exam(form = 'E1') {
  const s = empty();
  const response = course.run(s, start, { action: 'start', key: form, revision: 0 });
  const a = s.attempts[0]!;
  return {
    s,
    a,
    response,
    action: (action: string, extra: object = {}) =>
      course.run(s, start + 1000, { action, key: a.id, revision: s.revision, ...extra }),
  };
}
describe('Draft certification', () => {
  it('refuses production, a different issuer, missing opt-in and development identities', () => {
    const cfg = loadConfig({
      TERMINAL_SESSION_SECRET: crypto.randomUUID(),
      NODE_ENV: 'development',
      AUTH_MODE: 'oidc',
      OIDC_ISSUER: 'http://127.0.0.1:45873',
      OIDC_CLIENT_ID: 'preview',
      OIDC_AUDIENCE: 'preview',
      ALLOWED_ORIGINS: 'http://127.0.0.1:45871',
      PUBLIC_ORIGIN: 'http://127.0.0.1:45871',
    });
    expect(previewEnabled(cfg, '1')).toBe(true);
    expect(previewEnabled(cfg, undefined)).toBe(false);
    expect(previewEnabled({ ...cfg, nodeEnv: 'production' }, '1')).toBe(false);
    expect(previewEnabled({ ...cfg, auth: { ...cfg.auth, mode: 'development' } }, '1')).toBe(false);
    expect(previewEnabled({ ...cfg, auth: { ...cfg.auth, oidc: null } }, '1')).toBe(false);
  });
  it('projects only lesson prompts and interview questions, excluding restricted labs', () => {
    const c = course.catalog(['TF-014', 'TF-024']);
    expect(c.available).toEqual(['TF-024']);
    expect(c.labNotes['TF-024']).toContain('cannot prove');
    expect(c.units).toHaveLength(37);
    expect(c.units.flatMap((u) => u.checks)).toHaveLength(185);
    expect(c.prompts).toHaveLength(150);
    expect(c.pool).toHaveLength(300);
    expect(JSON.stringify(c)).not.toMatch(
      /"(answer|correct|incorrect|rubric|technical|simple|misconception|options)":/,
    );
  });
  it('saves a completed unit and requires a check response before returning the answer', () => {
    const s = empty();
    course.run(s, start, { action: 'complete', key: 'U6b', revision: 0 });
    expect(s.completed).toEqual(['U6b']);
    expect(() => course.run(s, start, { action: 'check', key: 'K6b-1', text: ' ', revision: 1 })).toThrow();
    const out = course.run(s, start, { action: 'check', key: 'K6b-1', text: 'writes', revision: 1 });
    expect(out.check?.answer).toBeTruthy();
    expect(course.run(s, start)).not.toHaveProperty('check');
  });
  it('blocks review and alternate feedback endpoints during an exam', () => {
    const { s, response, action } = exam();
    expect(JSON.stringify(response)).not.toMatch(
      /"(correct|incorrect|explanation|reference|rubric|feedback)":/,
    );
    for (const cmd of ['review', 'check', 'reveal', 'start'])
      expect(() => action(cmd, { index: 0 })).toThrow(Problem);
    expect(s.revision).toBe(1);
    action('save', { index: 9, values: [0], flag: true });
    const resumed = course.run(structuredClone(s), start + 5000);
    expect(resumed.state.attempts[0]?.index).toBe(9);
    expect(resumed.state.attempts[0]?.flags).toContain(response.items[9]!.id);
  });
  for (const form of ['E1', 'E2', 'E3', 'E4', 'E5']) {
    for (const n of [0, 47, 48, 60]) {
      it(form + ' scores ' + n + '/60 from server keys', () => {
        const { s, a, action } = exam(form);
        a.ids.slice(0, n).forEach((id, index) => action('save', { index, values: [...key(id)].reverse() }));
        action('finish');
        expect(a.result).toMatchObject({ points: n, passed: n >= 48 });
        expect(Object.keys(a.result!.objectives)).toHaveLength(37);
        expect(Object.keys(a.result!.domains)).toHaveLength(8);
        expect(() => action('finish')).toThrow();
        expect(action('review', { index: 0 }).feedback?.correct).toEqual(key(a.ids[0]!));
        course.run(s, start + 2000, { action: 'start', key: form, revision: s.revision });
        expect(s.attempts[0]?.id).not.toBe(a.id);
        expect(() => action('review', { index: 0 })).toThrow();
      });
    }
  }
  it('locks at exactly 60 minutes, including after a delayed read, with no partial credit', () => {
    const { a, s, action } = exam();
    const index = a.ids.findIndex((id) => key(id).length > 1);
    action('save', { index, values: key(a.ids[index]!).slice(0, 1) });
    expect(course.expire(s, start + 3599999)).toBe(false);
    expect(course.expire(s, start + 3600000)).toBe(true);
    expect(course.expire(s, start + 7200000)).toBe(false);
    expect(a.result?.points).toBe(0);
    expect(a.ended).toBe(start + 3600000);
    expect(() => action('save', { index, values: [] })).toThrow();
  });
  it('rejects invalid choices, duplicate starts, stale writes and foreign attempt ids', () => {
    const { a, s, action } = exam();
    for (const values of [[1, 1], [-1], [false], [99], ['0'], null, '0']) {
      expect(() => action('save', { index: 0, values })).toThrow(Problem);
    }
    expect(() => action('save', { index: 0, values: [0], owner: 'other' })).toThrow();
    expect(() => action('save', { index: 0, revision: 0 })).toThrow();
    expect(() => course.run(s, start, { action: 'start', key: 'E1', revision: 0 })).toThrow();
    expect(() =>
      course.run(empty(), start, { action: 'review', key: a.id, revision: 0, index: 0 }),
    ).toThrow();
  });
  it('grades practice once per item, tracks errors and filters bookmarked items', () => {
    const s = empty(),
      b = { domain: '', difficulty: '', objective: '', size: 50, mode: 'all' };
    const run = (action: string, key: string, payload: object = {}) =>
      course.run(s, start, { action, key, ...payload, revision: s.revision });
    run('start', 'practice', b);
    const a = s.attempts[0]!;
    a.ids.forEach((id, index) => {
      const values = key(id).length > 1 ? key(id).slice(0, 1) : key(id);
      const out = run('save', a.id, { index, values });
      expect(out.feedback?.correct).toEqual(key(id));
      expect(() => run('save', a.id, { index, values })).toThrow();
    });
    run('finish', a.id);
    expect(s.wrong.length).toBeGreaterThan(0);
    run('bookmark', s.wrong[0]!, { on: true });
    run('start', 'practice', { ...b, mode: 'bookmarks' });
    expect(s.attempts[0]!.ids).toEqual([s.wrong[0]]);
  });
});
