/**
 * Private-beta admission — unit coverage for `AdmissionPolicy` and
 * `loadAdmissionConfig`.
 *
 * End-to-end coverage (the real browser callback, a real bearer token, and an
 * already-open browser session losing access when its address is removed)
 * lives in `admission-wiring.test.ts`; this file is the fast,
 * no-network layer underneath it.
 */
import { describe, expect, it } from 'vitest';
import { AdmissionPolicy, openAdmissionPolicy } from '../src/auth/admission.js';
import { loadAdmissionConfig } from '../src/config.js';
import { AuthError, type AuthenticatedUser, type VerifiedClaims } from '../src/auth/identity.js';

function claims(overrides: Partial<VerifiedClaims> = {}): VerifiedClaims {
  return { issuer: 'https://issuer.example.com/', subject: 'sub-1', ...overrides };
}

function user(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    userId: 'usr-1',
    issuer: 'https://issuer.example.com/',
    subject: 'sub-1',
    role: 'STUDENT',
    source: 'oidc',
    ...overrides,
  };
}

const APPROVED = new Set(['alice@example.com']);

describe('AdmissionPolicy.assertLoginAdmitted', () => {
  const policy = new AdmissionPolicy({ mode: 'allowlist', approvedEmails: APPROVED });

  it('admits a verified identity on the allowlist', () => {
    expect(() =>
      policy.assertLoginAdmitted(claims({ email: 'alice@example.com', emailVerified: true })),
    ).not.toThrow();
  });

  it('admits case-insensitively and trims whitespace, because an operator typed the list by hand', () => {
    expect(() =>
      policy.assertLoginAdmitted(claims({ email: '  Alice@Example.com  ', emailVerified: true })),
    ).not.toThrow();
  });

  it('refuses a verified identity not on the allowlist', () => {
    expect(() =>
      policy.assertLoginAdmitted(claims({ email: 'mallory@example.com', emailVerified: true })),
    ).toThrow(AuthError);
    try {
      policy.assertLoginAdmitted(claims({ email: 'mallory@example.com', emailVerified: true }));
      expect.unreachable();
    } catch (error) {
      expect((error as AuthError).code).toBe('AUTH_NOT_ADMITTED');
    }
  });

  it('refuses a missing email claim', () => {
    expect(() => policy.assertLoginAdmitted(claims({ emailVerified: true }))).toThrow(
      expect.objectContaining({ code: 'AUTH_NOT_ADMITTED' }),
    );
  });

  it('refuses a missing email_verified claim', () => {
    expect(() => policy.assertLoginAdmitted(claims({ email: 'alice@example.com' }))).toThrow(
      expect.objectContaining({ code: 'AUTH_NOT_ADMITTED' }),
    );
  });

  it('refuses email_verified: false', () => {
    expect(() =>
      policy.assertLoginAdmitted(claims({ email: 'alice@example.com', emailVerified: false })),
    ).toThrow(expect.objectContaining({ code: 'AUTH_NOT_ADMITTED' }));
  });

  it('refuses an email_verified claim of the wrong type, rather than coercing it', () => {
    // A provider — or a token this platform should not trust — sending
    // "true" (string) or 1 (number) must not pass a `=== true` check that was
    // loosened anywhere along the way.
    for (const malformed of ['true', 1, 'yes', {}, [], null]) {
      expect(
        () => policy.assertLoginAdmitted(claims({ email: 'alice@example.com', emailVerified: malformed })),
        JSON.stringify(malformed),
      ).toThrow(expect.objectContaining({ code: 'AUTH_NOT_ADMITTED' }));
    }
  });

  it('gives the same refusal message regardless of which check failed — no oracle', () => {
    const outcomes = [
      claims({ emailVerified: true }), // missing email
      claims({ email: 'alice@example.com' }), // missing verified
      claims({ email: 'alice@example.com', emailVerified: false }), // unverified
      claims({ email: 'mallory@example.com', emailVerified: true }), // unauthorized
    ].map((c) => {
      try {
        policy.assertLoginAdmitted(c);
        return 'admitted';
      } catch (error) {
        return (error as AuthError).message;
      }
    });
    expect(new Set(outcomes).size).toBe(1);
  });

  it('admits everyone in open mode, verified or not', () => {
    const open = openAdmissionPolicy();
    expect(() => open.assertLoginAdmitted(claims())).not.toThrow();
    expect(() => open.assertLoginAdmitted(claims({ email: 'anyone@example.com', emailVerified: false }))).not.toThrow();
  });
});

describe('AdmissionPolicy.assertSessionAdmitted', () => {
  it('admits an already-signed-in account whose stored email is still on the list', () => {
    const policy = new AdmissionPolicy({ mode: 'allowlist', approvedEmails: APPROVED });
    expect(() => policy.assertSessionAdmitted(user({ email: 'alice@example.com' }))).not.toThrow();
  });

  it('refuses a session once its account is no longer on the list — the revocation path', () => {
    // The allowlist was edited (alice removed) and the deployment restarted
    // with the new configuration; alice's browser still carries a cookie from
    // before. Nothing about her session row changed — only the policy did.
    const afterRemoval = new AdmissionPolicy({ mode: 'allowlist', approvedEmails: new Set(['bob@example.com']) });
    expect(() => afterRemoval.assertSessionAdmitted(user({ email: 'alice@example.com' }))).toThrow(
      expect.objectContaining({ code: 'AUTH_NOT_ADMITTED' }),
    );
  });

  it('refuses a stored account with no email at all', () => {
    const policy = new AdmissionPolicy({ mode: 'allowlist', approvedEmails: APPROVED });
    expect(() => policy.assertSessionAdmitted(user())).toThrow(AuthError);
  });

  it('admits an approved administrator exactly like any other approved address', () => {
    // Admission gates by email; role is a separate, database-assigned fact
    // (identity.ts). An operator admits an administrator the same way as a
    // student — by putting their address on the list.
    const policy = new AdmissionPolicy({
      mode: 'allowlist',
      approvedEmails: new Set(['admin@example.com']),
    });
    expect(() =>
      policy.assertSessionAdmitted(user({ email: 'admin@example.com', role: 'ADMIN' })),
    ).not.toThrow();
  });

  it('never consults open mode at all — every stored account passes', () => {
    const open = openAdmissionPolicy();
    expect(() => open.assertSessionAdmitted(user())).not.toThrow();
  });
});

describe('loadAdmissionConfig', () => {
  it('defaults to open outside production — existing dev/test behaviour, unchanged', () => {
    expect(loadAdmissionConfig({} as NodeJS.ProcessEnv).mode).toBe('open');
    expect(loadAdmissionConfig({ NODE_ENV: 'test' } as NodeJS.ProcessEnv).mode).toBe('open');
    expect(loadAdmissionConfig({ NODE_ENV: 'development' } as NodeJS.ProcessEnv).mode).toBe('open');
  });

  it('defaults to allowlist under NODE_ENV=production, and fails closed with no addresses configured', () => {
    expect(() => loadAdmissionConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow(
      /ADMISSION_APPROVED_EMAILS/,
    );
  });

  it('refuses an explicit ADMISSION_MODE=open under NODE_ENV=production', () => {
    expect(() =>
      loadAdmissionConfig({
        NODE_ENV: 'production',
        ADMISSION_MODE: 'open',
        ADMISSION_APPROVED_EMAILS: 'alice@example.com',
      } as NodeJS.ProcessEnv),
    ).toThrow(/refuses ADMISSION_MODE=open/);
  });

  it('refuses allowlist mode with an empty ADMISSION_APPROVED_EMAILS outside production too', () => {
    expect(() =>
      loadAdmissionConfig({ ADMISSION_MODE: 'allowlist' } as NodeJS.ProcessEnv),
    ).toThrow(/ADMISSION_APPROVED_EMAILS/);
  });

  it('refuses a malformed address in the list, rather than silently dropping it', () => {
    expect(() =>
      loadAdmissionConfig({
        NODE_ENV: 'production',
        ADMISSION_APPROVED_EMAILS: 'alice@example.com, not-an-email',
      } as NodeJS.ProcessEnv),
    ).toThrow(/not a valid email/);
  });

  it('never echoes any configured address — valid or malformed — in the refusal message', () => {
    // A refusal here reaches the container's startup log. Naming the bad
    // entry by its position (`entry 2`) is enough for the operator who set
    // it to find it; echoing the value would put a student's address, or a
    // real one typo'd into an otherwise-fine list, into that log line.
    const addresses = ['alice@example.com', 'not-an-email', 'bob@example.com', 'mallory+beta@example.org'];
    try {
      loadAdmissionConfig({
        NODE_ENV: 'production',
        ADMISSION_APPROVED_EMAILS: addresses.join(', '),
      } as NodeJS.ProcessEnv);
      expect.unreachable('expected loadAdmissionConfig to refuse');
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toMatch(/entry 2/);
      for (const address of addresses) {
        expect(message).not.toContain(address);
        expect(message.toLowerCase()).not.toContain(address.toLowerCase());
      }
    }
  });

  it('never echoes an address in the "empty allowlist" refusal either', () => {
    // Defence in depth: even a refusal that is not directly about a
    // malformed entry must not be the one place an address leaks, now or
    // after a future edit to this message.
    try {
      loadAdmissionConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv);
      expect.unreachable('expected loadAdmissionConfig to refuse');
    } catch (error) {
      expect((error as Error).message).not.toMatch(/@/);
    }
  });

  it('refuses an unrecognised ADMISSION_MODE', () => {
    expect(() => loadAdmissionConfig({ ADMISSION_MODE: 'everyone' } as NodeJS.ProcessEnv)).toThrow(
      /ADMISSION_MODE must be/,
    );
  });

  it('accepts a valid production allowlist: trimmed, lower-cased, de-duplicated', () => {
    const config = loadAdmissionConfig({
      NODE_ENV: 'production',
      ADMISSION_APPROVED_EMAILS: ' Alice@Example.com, bob@example.com,alice@example.com ',
    } as NodeJS.ProcessEnv);
    expect(config.mode).toBe('allowlist');
    expect(config.approvedEmails).toEqual(new Set(['alice@example.com', 'bob@example.com']));
  });
});

describe('admission email validation complexity', () => {
  it('rejects a long malformed address without polynomial backtracking', () => {
    const malformed = '!@!.' + '!.'.repeat(50000) + '@';

    expect(() =>
      loadAdmissionConfig({
        NODE_ENV: 'production',
        ADMISSION_MODE: 'allowlist',
        ADMISSION_APPROVED_EMAILS: malformed,
      }),
    ).toThrow(/not a valid email/);
  });
});
