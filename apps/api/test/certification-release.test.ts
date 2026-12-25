import { describe, expect, it } from 'vitest';
import { Course } from '../src/certification/course.js';
import { editionDigest, readEdition, verifyEdition, type Edition } from '../src/certification/release.js';
import { configuredCourse, courseEnabled } from '../src/certification/router.js';
import { loadConfig } from '../src/config.js';

// Fully synthetic fixture. No editorial records are rewritten or approved.
function fixture(): Edition {
  const units = Array.from({ length: 37 }, (_, i) => ({
    id: 'unit' + i,
    objective: 'topic' + i,
    checks: Array.from({ length: 5 }, (_, n) => ({ id: 'check' + i + '-' + n })),
  }));
  const bank = Array.from({ length: 300 }, (_, i) => ({
    id: 'q' + i,
    objective: 'topic' + (i % 37),
    question: 'fixture ' + i,
    type: 'single',
    options: ['yes', 'no'],
    correct: [0],
    incorrect: { 1: 'fixture' },
  }));
  const prompts = Array.from({ length: 150 }, (_, i) => ({
    id: 'prompt' + i,
    objective: 'topic' + (i % 37),
  }));
  const forms = Array.from({ length: 5 }, (_, i) => ({
    id: 'form' + i,
    minutes: 60,
    passingPercent: 80,
    items: bank
      .slice(60 * i, 60 * i + 60)
      .map(({ id, type, question, options }) => ({ id, type, question, options: [...options] })),
  }));
  const independentApproval = [...units, ...bank, ...prompts, ...forms].map((x) => x.id);
  return {
    status: {
      version: '004-release-1',
      independentApproval,
      pendingReview: [],
      quarantined: [],
      failedReferences: [],
    },
    units,
    bank,
    prompts,
    forms,
    domains: Array(8).fill('topic'),
    rules: {},
  } as unknown as Edition;
}
const check = (e: Edition) => verifyEdition(e, { [e.status.version]: editionDigest(e) });
describe('Certification release boundary', () => {
  it('accepts a complete synthetic edition only with its pinned digest', () => {
    const e = fixture();
    expect(check(e)).toBe(true);
    const pin = editionDigest(e);
    e.bank[0]!.question = 'changed';
    expect(verifyEdition(e, { [e.status.version]: pin })).toBe(false);
  });
  it('refuses the current draft even if someone provides a digest', () => {
    const draft = readEdition();
    expect(check(draft)).toBe(false);
    expect(Course.approved()).toBeUndefined();
  });
  it('production cannot mount the preview or promote the draft via environment', () => {
    const cfg = loadConfig({
      TERMINAL_SESSION_SECRET: crypto.randomUUID(),
      AUTH_MODE: 'oidc',
      OIDC_ISSUER: 'http://127.0.0.1:45873',
      OIDC_CLIENT_ID: 'preview',
      OIDC_AUDIENCE: 'preview',
      NODE_ENV: 'development',
      PUBLIC_ORIGIN: 'http://127.0.0.1:45871',
      ALLOWED_ORIGINS: 'http://127.0.0.1:45871',
    });
    const local = configuredCourse(cfg, { CERT_LOCAL: '1' })!;
    expect(local.mode).toBe('preview');
    const prod = {
      ...cfg,
      nodeEnv: 'production',
      auth: { ...cfg.auth, oidc: { ...cfg.auth.oidc!, issuer: 'https://issuer.invalid' } },
    };
    expect(courseEnabled(prod, local, { CERT_LOCAL: '1', CERT_RELEASE: local.version })).toBe(false);
    expect(configuredCourse(prod, { CERT_LOCAL: '1' })).toBeUndefined();
    expect(configuredCourse(prod, { CERT_RELEASE: '004-release-1' })).toBeUndefined();
    expect(configuredCourse(prod, { CERT_RELEASE: local.version })).toBeUndefined();
  });
  for (const [name, mutate] of Object.entries<(e: Edition) => void>({
    invalidKey: (e: Edition) => {
      e.bank[0]!.correct = [9];
    },
    leakedField: (e: Edition) => Object.assign(e.forms[0]!.items[0]!, { correct: [0] }),
    duplicatedCheck: (e: Edition) => {
      e.units[0]!.checks[0]!.id = e.units[0]!.checks[1]!.id;
    },
    pending: (e: Edition) => e.status.pendingReview.push('q1'),
    unknown: (e: Edition) => {
      e.status.independentApproval[0] = 'unknown';
    },
    missing: (e: Edition) => e.status.independentApproval.pop(),
    duplicated: (e: Edition) => e.status.independentApproval.push('q1'),
    quarantine: (e: Edition) => e.status.quarantined.push('bank.json'),
    references: (e: Edition) => e.status.failedReferences.push('unresolved'),
    reordered: (e: Edition) => e.forms[0]!.items[0]!.options.reverse(),
    overlap: (e: Edition) => {
      e.forms[0]!.items[0] = e.forms[1]!.items[0]!;
    },
    incomplete: (e: Edition) => e.units[0]!.checks.pop(),
    threshold: (e: Edition) => {
      e.forms[0]!.passingPercent = 75;
    },
  }))
    it('refuses ' + name + ' even with matching digest', () => {
      const e = fixture();
      mutate(e);
      expect(check(e)).toBe(false);
    });
});
