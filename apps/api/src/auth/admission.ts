/**
 * Private-beta admission policy.
 *
 * The platform's existing authentication proves *who* a caller is — a verified
 * `(issuer, subject)` pair, per `identity.ts`. It says nothing about *whether
 * this deployment admits them*: Google OAuth in Testing mode with basic scopes
 * will hand back a verified token for any Google account, and entitlement
 * enforcement (`access/entitlements.ts`) only gates lab use, never sign-in or
 * account creation. For a private beta of five named students, that gap is the
 * whole platform.
 *
 * This module is the gate, applied in three places — deliberately not four:
 *
 *   1. `resolvers.ts` (`OidcIdentityResolver`)     bearer-token sign-in
 *   2. `routes/auth.ts` (the browser callback)     browser sign-in
 *   3. `browser-authenticator.ts`                  every subsequent cookie
 *
 * (1) and (2) run `assertLoginAdmitted` on the freshly verified claims,
 * *before* `UserRepository.upsert` ever runs — an unadmitted caller creates no
 * account and changes no row. (3) runs `assertSessionAdmitted` on every single
 * cookie-authenticated request, against the stored account's current email —
 * not the original token, which is long gone — so that removing an address
 * from the allowlist cuts off an already-open browser session on its very
 * next request, with no change to the session store itself.
 *
 * Identity is never widened by this. Admission is an additional, revocable
 * gate by email; it is not how two accounts are merged, how a role is
 * assigned, or how an entitlement is granted (`identity.ts`'s own rule —
 * `(issuer, subject)` is canonical — is unchanged). And email is never
 * trusted by itself: a claim is admitted only when `email_verified` is the
 * literal boolean `true`. Google's own guidance is that a verified email does
 * not guarantee *permanent* ownership of a third-party address — a verified
 * email today says nothing about who holds it tomorrow — which is exactly why
 * admission is re-checked every request rather than only at first sign-in.
 */
import { AuthError, type AuthenticatedUser, type VerifiedClaims } from './identity.js';

export type AdmissionMode = 'open' | 'allowlist';

export interface AdmissionConfig {
  /**
   * `open`: every identity this deployment's OIDC provider verifies is
   * admitted — the behaviour before this module existed, and the only mode
   * outside an explicitly configured private beta.
   *
   * `allowlist`: only a verified, `email_verified: true` address on
   * `approvedEmails` is admitted. The production default — see `config.ts`.
   */
  mode: AdmissionMode;
  /** Normalized (trimmed, lower-cased) approved addresses. Ignored in `open` mode. */
  approvedEmails: ReadonlySet<string>;
}

/**
 * One message for every reason admission can refuse — missing email,
 * unverified email, or an email simply not on the list. Distinguishing them
 * would tell an unadmitted caller which part of their account to fix, which is
 * exactly the oracle `oidc.ts` and `production-auth.ts` already refuse to give
 * for every other authentication failure in this codebase.
 */
const REFUSAL_MESSAGE = 'This account is not admitted to this deployment.';

function notAdmitted(): AuthError {
  return new AuthError('AUTH_NOT_ADMITTED', REFUSAL_MESSAGE);
}

function normalizedEmail(email: string | undefined): string | undefined {
  const trimmed = email?.trim().toLowerCase();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export class AdmissionPolicy {
  readonly #mode: AdmissionMode;
  readonly #approvedEmails: ReadonlySet<string>;

  constructor(config: AdmissionConfig) {
    this.#mode = config.mode;
    this.#approvedEmails = config.approvedEmails;
  }

  get mode(): AdmissionMode {
    return this.#mode;
  }

  /**
   * Gate a freshly verified token, before it is ever turned into a `users`
   * row. Called by the bearer-token resolver and the browser callback, both
   * strictly before `UserRepository.upsert`.
   *
   * Issuer trust and signature verification already happened in `oidc.ts` —
   * this checks only the email claim, and only in `allowlist` mode.
   */
  assertLoginAdmitted(claims: VerifiedClaims): void {
    if (this.#mode === 'open') return;
    // Strictly `true`: not `"true"`, not `1`, not absent. Any other shape is a
    // claim this platform cannot act on.
    if (claims.emailVerified !== true) throw notAdmitted();
    const email = normalizedEmail(claims.email);
    if (!email || !this.#approvedEmails.has(email)) throw notAdmitted();
  }

  /**
   * Re-checked on every cookie-authenticated request, against the signed-in
   * account's *currently stored* email — never against the original token,
   * which was consumed at sign-in and no longer exists. This is what makes
   * removing an address from the allowlist take effect for a session that is
   * already open: the very next request that session makes is refused,
   * without touching the session store, the user row, or the cookie.
   */
  assertSessionAdmitted(user: AuthenticatedUser): void {
    if (this.#mode === 'open') return;
    const email = normalizedEmail(user.email);
    if (!email || !this.#approvedEmails.has(email)) throw notAdmitted();
  }
}

/** An admission policy that admits everyone — the pre-existing behaviour. */
export function openAdmissionPolicy(): AdmissionPolicy {
  return new AdmissionPolicy({ mode: 'open', approvedEmails: new Set() });
}
