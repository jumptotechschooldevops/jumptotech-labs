/**
 * Browser sign-in — PLATFORM-010.
 *
 * ```text
 *   GET  /auth/config    can this deployment sign anyone in, and how
 *   GET  /auth/session   who am I  (200 signed in / 200 signed out — never 401)
 *   GET  /auth/login     302 to the identity provider
 *   GET  /auth/callback  302 back to the app, with the session cookie set
 *   POST /auth/logout    destroy the server-side session, clear the cookie
 * ```
 *
 * These routes sit **outside** `authenticate`, deliberately: three of them are
 * how an unauthenticated caller becomes authenticated, and `/auth/session` has
 * to be able to answer "nobody" without that being an error.
 *
 * ## What never appears here
 *
 * No response body, redirect URL, log line, or error message in this file
 * contains the client secret, an authorization code, an ID token, an access
 * token, or the session cookie value. The two places a secret is legitimately
 * handled — the token-endpoint POST body and the `Set-Cookie` header — are both
 * server-to-somewhere-specific, and neither is echoed back.
 *
 * ## Why `/auth/session` is not 401
 *
 * The frontend calls it on load to decide whether to render a sign-in button. A
 * 401 there would be indistinguishable from a real authorization failure inside
 * the app, and the client would have to special-case one path to avoid a
 * redirect loop. "Signed out" is a successful answer to "who am I".
 */
import { Router, type Request, type Response } from 'express';
import { AuthError, type AuthenticatedUser } from '../auth/identity.js';
import type { AuthSessionStore } from '../auth/browser-session.js';
import type { BrowserSessionAuthenticator } from '../auth/browser-authenticator.js';
import type { OidcBrowserClient } from '../auth/oidc-client.js';
import { assertNonceMatches } from '../auth/oidc-client.js';
import { safeEquals } from '../auth/oidc-client.js';
import type { TokenVerifier } from '../auth/oidc.js';
import type { UserRepository } from '../auth/users.js';
import { openAdmissionPolicy, type AdmissionPolicy } from '../auth/admission.js';
import {
  clearCookie,
  openTransaction,
  parseCookies,
  sealTransaction,
  serializeCookie,
  type AuthTransaction,
  type CookieAttributes,
} from '../auth/cookies.js';
import type { AUTH_CALLBACK_OUTCOMES, AUTH_LOGIN_OUTCOMES } from '@jumptotech/observability';
import type { AuthCookieConfig } from '../config.js';
import { asyncRoute, sendError, sendOk, type ApiErrorBody } from '../http.js';

/** How long a half-finished sign-in may sit before it must be restarted. */
const TRANSACTION_TTL_SECONDS = 10 * 60;
const TRANSACTION_COOKIE_SUFFIX = '_tx';
/**
 * The transaction cookie is only ever read by `/auth/callback`, so it is only
 * ever sent under `/auth` (BETA-P0-014). It used to ride along on every API
 * request for ten minutes after each sign-in attempt.
 */
const TRANSACTION_COOKIE_PATH = '/auth';

export interface AuthRoutesDeps {
  /** Null when this deployment has no browser sign-in configured. */
  client: OidcBrowserClient | null;
  /** Verifies the ID token. Audience is the *client id*, not the API audience. */
  idTokenVerifier: TokenVerifier | null;
  users: UserRepository;
  authSessions: AuthSessionStore;
  browser: BrowserSessionAuthenticator;
  /**
   * Private-beta admission, gating the callback strictly before `users.upsert`
   * runs — an unadmitted caller creates no account and no browser session.
   * Defaults to the open policy (admits everyone), the pre-existing behaviour.
   */
  admission?: AdmissionPolicy;
  cookie: AuthCookieConfig;
  /** Where the browser is sent after sign-in and sign-out. */
  appUrl: string;
  /** Signs the sign-in transaction cookie. */
  transactionSecret: string;
  /** `development` deployments report themselves as such rather than pretending. */
  mode: 'oidc' | 'development';
  logger?: (message: string) => void;
  /**
   * Why a callback did not sign anyone in — `auth.callback.failed`.
   *
   * The outcome counter says *that* callbacks fail; this says which step and
   * why. Without it, a token endpoint timing out, an ID token that did not
   * verify and the user store (PostgreSQL) refusing the write were all one
   * silent `verification_failed`, and `OidcSignInFailures` could not be told
   * from a database outage. Defaults to `logger`.
   */
  callbackLogger?: (message: string) => void;
  /**
   * Counts each callback's outcome — BETA-P0-018. A closed code from
   * `AUTH_CALLBACK_OUTCOMES`, never the provider's error text.
   */
  onCallback?: (outcome: (typeof AUTH_CALLBACK_OUTCOMES)[number]) => void;
  /**
   * Every `/auth/login` by outcome, from `AUTH_LOGIN_OUTCOMES`. Without it an
   * identity provider that is down was invisible: sign-in failed before any
   * callback existed to count.
   */
  onLogin?: (outcome: (typeof AUTH_LOGIN_OUTCOMES)[number]) => void;
}

function cookieAttributes(cookie: AuthCookieConfig, maxAgeSeconds?: number): CookieAttributes {
  return {
    secure: cookie.secure,
    sameSite: 'lax',
    path: '/',
    domain: cookie.domain,
    ...(maxAgeSeconds === undefined ? {} : { maxAgeSeconds }),
  };
}

function transactionCookieAttributes(cookie: AuthCookieConfig, maxAgeSeconds?: number): CookieAttributes {
  return { ...cookieAttributes(cookie, maxAgeSeconds), path: TRANSACTION_COOKIE_PATH };
}

/**
 * The identity block the frontend renders from.
 *
 * `userId` is deliberately absent. It is an internal surrogate key, the browser
 * has no use for it, and every route resolves ownership from the session record
 * server-side — so publishing it would only create something for a client to be
 * tempted to send back.
 */
export function toIdentityPayload(user: AuthenticatedUser) {
  return {
    subject: user.subject,
    issuer: user.issuer,
    ...(user.email ? { email: user.email } : {}),
    ...(user.displayName ? { displayName: user.displayName } : {}),
    role: user.role,
    source: user.source,
  };
}

/**
 * Sanitise the post-sign-in destination.
 *
 * A `returnTo` that a caller controls is an open-redirect waiting to happen, so
 * only a same-origin *path* is accepted — never an absolute URL, never a
 * protocol-relative `//evil.example`, never a backslash variant. Anything else
 * silently becomes the app root, because a failed redirect target is not worth
 * an error page.
 */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return '/';
  if (!value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.startsWith('/\\')) return '/';
  /*
   * Control characters are refused, written as escapes on purpose.
   *
   * This class previously held the raw 0x00 and 0x1F bytes. It behaved
   * correctly, but a security guard whose source form is invisible in an
   * editor — and reads as "[ -]" in a grep — is one formatter, linter, or
   * copy-paste away from silently becoming a different check. DEL joins CR
   * and LF for the same reason: it has no business in a URL path.
   */
  if (/[\u0000-\u001F\u007F]/.test(value)) return '/';
  return value;
}


/**
 * Why a browser's sign-in did not complete, in words the app can explain.
 *
 * A closed vocabulary the app maps to its own text — never the provider's
 * `error_description`, never which check failed (see `authErrorResponse`).
 */
export type SignInFailure = 'cancelled' | 'expired' | 'unavailable' | 'failed';

/**
 * Where a browser whose sign-in failed is sent: back into the app, at the page
 * it started from, with `?signin=<reason>` for the app to explain and strip.
 *
 * `/auth/login` and `/auth/callback` are top-level navigations. Answering them
 * with the API's JSON error left a student who pressed Cancel at the provider
 * — or whose sign-in page sat open too long, or who signed in from two tabs —
 * on a page of raw JSON with no way back but the address bar.
 */
export function signInFailureLocation(appUrl: string, returnTo: unknown, reason: SignInFailure): string {
  const target = new URL(safeReturnTo(returnTo), 'http://app.invalid');
  target.searchParams.set('signin', reason);
  return `${appUrl}${target.pathname}${target.search}${target.hash}`;
}

/** A browser navigation (`Accept: text/html…`) rather than an API client asking for JSON. */
function isBrowserNavigation(req: Request): boolean {
  return req.accepts(['json', 'html']) === 'html';
}

export function createAuthRoutes(deps: AuthRoutesDeps): Router {
  const router = Router();
  const log = deps.logger ?? (() => undefined);
  const logCallbackFailure = deps.callbackLogger ?? log;
  const admission = deps.admission ?? openAdmissionPolicy();
  const txCookieName = `${deps.cookie.name}${TRANSACTION_COOKIE_SUFFIX}`;

  /**
   * Refuse a sign-in step. A browser is taken back to the app with a reason it
   * can explain; any other caller gets the JSON error, as before.
   */
  const refuseSignIn = (
    req: Request,
    res: Response,
    reason: SignInFailure,
    returnTo: unknown,
    status: number,
    body: ApiErrorBody,
  ): void => {
    if (isBrowserNavigation(req)) {
      res.redirect(302, signInFailureLocation(deps.appUrl, returnTo, reason));
      return;
    }
    sendError(res, status, body);
  };

  /*
   * Nothing under /auth may be cached (BETA-P0-014).
   *
   * `/auth/session` answers "who is this browser" and `/auth/callback` carries
   * a `Set-Cookie` with a fresh session id. A shared cache or a CDN in front of
   * the deployment that stored either would hand one student's answer — or
   * session — to the next request for the same URL.
   */
  router.use((_req, res, next) => {
    res.setHeader('cache-control', 'no-store');
    next();
  });

  /** True when this deployment can actually complete a sign-in. */
  const signInAvailable = (): boolean => deps.client !== null && deps.idTokenVerifier !== null;

  // GET /auth/config -------------------------------------------------------
  // Lets the UI render honestly on a deployment with no identity provider
  // configured, instead of offering a button that leads to a 503.
  router.get('/config', (_req: Request, res: Response) => {
    sendOk(res, {
      mode: deps.mode,
      signInAvailable: signInAvailable(),
      loginPath: '/auth/login',
      logoutPath: '/auth/logout',
      sessionPath: '/auth/session',
    });
  });

  // GET /auth/session ------------------------------------------------------
  router.get('/session', asyncRoute(async (req, res) => {
    let user: AuthenticatedUser | null = null;
    try {
      user = await deps.browser.authenticate(req.get('cookie'));
    } catch (error) {
      if (!(error instanceof AuthError)) {
        /*
         * The store could not answer (a PostgreSQL restart, a pool timeout).
         * That says nothing about the cookie, so it is neither "signed out" nor
         * cleared: clearing it here signed a student with a lab open out for
         * good over a database blip. The browser keeps its app mounted on a
         * failed re-check and asks again later.
         */
        log(`session check could not reach the session store: ${error instanceof Error ? error.name : 'error'}`);
        res.setHeader('retry-after', '5');
        sendError(res, 503, {
          code: 'AUTH_UNAVAILABLE',
          message: 'Your sign-in could not be checked right now.',
          remediation: 'Try again in a moment. You are still signed in.',
        });
        return;
      }
      /*
       * An expired or unusable cookie is "signed out", not an error.
       *
       * The cookie is also cleared, so the browser stops sending a value that
       * will never work again — otherwise every subsequent request pays for a
       * failed lookup and the user sees no reason to sign in again.
       */
      res.setHeader('set-cookie', clearCookie(deps.cookie.name, cookieAttributes(deps.cookie)));
    }

    sendOk(res, {
      authenticated: user !== null,
      signInAvailable: signInAvailable(),
      mode: deps.mode,
      ...(user ? { identity: toIdentityPayload(user) } : {}),
    });
  }));

  // GET /auth/login --------------------------------------------------------
  router.get('/login', asyncRoute(async (req, res) => {
    const outcome = (value: (typeof AUTH_LOGIN_OUTCOMES)[number]): void => {
      try {
        deps.onLogin?.(value);
      } catch {
        /* counting a sign-in must never break one */
      }
    };

    if (!deps.client) {
      outcome('not_configured');
      sendError(res, 503, {
        code: 'AUTH_NOT_CONFIGURED',
        message: 'This deployment has no identity provider configured.',
        remediation: 'Set OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET and OIDC_AUDIENCE.',
      });
      return;
    }

    let request;
    try {
      request = await deps.client.authorizationRequest();
    } catch (error) {
      const code = error instanceof AuthError ? error.code : 'unknown';
      outcome(code === 'AUTH_PROVIDER_UNAVAILABLE' ? 'provider_unavailable' : code === 'AUTH_MISCONFIGURED' ? 'misconfigured' : 'failed');
      // The code and our own message only: provider text never reaches a log.
      log(`sign-in could not start: ${code}${error instanceof AuthError ? ` — ${error.message}` : ''}`);
      // The provider's discovery or keys could not be read: nothing the student can fix by retrying at once.
      const { status, body, retryAfter } = authErrorResponse(error, 'start sign-in');
      if (retryAfter) res.setHeader('retry-after', retryAfter);
      refuseSignIn(req, res, 'unavailable', req.query.returnTo, status, body);
      return;
    }

    const transaction: AuthTransaction = {
      state: request.state,
      nonce: request.nonce,
      codeVerifier: request.codeVerifier,
      returnTo: safeReturnTo(req.query.returnTo),
      exp: Math.floor(Date.now() / 1000) + TRANSACTION_TTL_SECONDS,
    };

    res.setHeader(
      'set-cookie',
      serializeCookie(
        txCookieName,
        sealTransaction(transaction, deps.transactionSecret),
        transactionCookieAttributes(deps.cookie, TRANSACTION_TTL_SECONDS),
      ),
    );
    // 302 rather than a JSON body with a URL: the browser must *navigate*, and
    // a fetch that returned the URL would need the page to redirect itself,
    // which is a second place to get the destination wrong.
    outcome('redirected');
    res.redirect(302, request.url);
  }));

  // GET /auth/callback -----------------------------------------------------
  router.get('/callback', asyncRoute(async (req, res) => {
    const outcome = (value: (typeof AUTH_CALLBACK_OUTCOMES)[number]): void => {
      try {
        deps.onCallback?.(value);
      } catch {
        /* counting a sign-in must never break one */
      }
    };

    if (!deps.client || !deps.idTokenVerifier) {
      outcome('not_configured');
      sendError(res, 503, {
        code: 'AUTH_NOT_CONFIGURED',
        message: 'This deployment has no identity provider configured.',
      });
      return;
    }

    const clearTx = clearCookie(txCookieName, transactionCookieAttributes(deps.cookie));

    /*
     * The provider reporting a failure is not our failure to hide.
     *
     * `error_description` is provider-controlled text, so it is logged and not
     * reflected: reflecting it would put an attacker-influenced string on a
     * page the user is about to trust.
     */
    if (typeof req.query.error === 'string') {
      logCallbackFailure(`sign-in refused by the identity provider: ${String(req.query.error).slice(0, 200)}`);
      outcome('provider_refused');
      res.setHeader('set-cookie', clearTx);
      // `access_denied` is what a provider sends when the user presses Cancel.
      const pending = openTransaction(parseCookies(req.get('cookie'))[txCookieName], deps.transactionSecret);
      refuseSignIn(req, res, req.query.error === 'access_denied' ? 'cancelled' : 'failed', pending?.returnTo, 401, {
        code: 'AUTH_REFUSED',
        message: 'The identity provider did not complete sign-in.',
        remediation: 'Try signing in again.',
      });
      return;
    }

    const transaction = openTransaction(parseCookies(req.get('cookie'))[txCookieName], deps.transactionSecret);
    if (!transaction) {
      outcome('no_transaction');
      res.setHeader('set-cookie', clearTx);
      // Started more than ten minutes ago, replayed with Back, or finished in another tab.
      refuseSignIn(req, res, 'expired', undefined, 400, {
        code: 'AUTH_NO_TRANSACTION',
        message: 'This sign-in could not be matched to a request from this browser.',
        remediation: 'Start sign-in again from the application.',
      });
      return;
    }

    // CSRF defence: the state we minted must come back exactly.
    if (!safeEquals(req.query.state, transaction.state)) {
      outcome('state_mismatch');
      res.setHeader('set-cookie', clearTx);
      // Two sign-ins at once (two tabs): this browser's newer one replaced this one's transaction.
      refuseSignIn(req, res, 'expired', undefined, 400, {
        code: 'AUTH_STATE_MISMATCH',
        message: 'This sign-in could not be matched to a request from this browser.',
        remediation: 'Start sign-in again from the application.',
      });
      return;
    }

    const code = req.query.code;
    if (typeof code !== 'string' || code.length === 0 || code.length > 4096) {
      outcome('no_code');
      res.setHeader('set-cookie', clearTx);
      refuseSignIn(req, res, 'failed', transaction.returnTo, 400, {
        code: 'AUTH_NO_CODE',
        message: 'The identity provider returned no authorization code.',
      });
      return;
    }

    let user: AuthenticatedUser;
    try {
      const tokens = await deps.client.exchangeCode(code, transaction.codeVerifier);
      const claims = await deps.idTokenVerifier.verify(tokens.idToken);
      // Replay defence: this token must answer *this* authorization request.
      assertNonceMatches(claims.nonce, transaction.nonce);
      // Private-beta admission, strictly before any account is created or
      // updated: an unadmitted identity never reaches `users.upsert` and never
      // gets a browser session.
      admission.assertLoginAdmitted(claims);
      // The access token and ID token stop here. Only the claims go further,
      // and only as a user row.
      user = await deps.users.upsert(claims);
    } catch (error) {
      const unavailable = error instanceof AuthError && error.code === 'AUTH_PROVIDER_UNAVAILABLE';
      outcome(unavailable ? 'provider_unavailable' : 'verification_failed');
      // Every cause, not only the provider being down. An AuthError's message
      // is the platform's own; anything else (the user store, most of all) is
      // named by class, and the logger redacts the message either way.
      logCallbackFailure(
        error instanceof AuthError
          ? `sign-in could not complete: ${error.code} — ${error.message}`
          : `sign-in could not complete: ${error instanceof Error ? error.name : 'Error'} (not an identity-provider error; the user store is the usual cause) — ${error instanceof Error ? error.message : String(error)}`,
      );
      res.setHeader('set-cookie', clearTx);
      const { status, body, retryAfter } = authErrorResponse(error, 'complete sign-in');
      if (retryAfter) res.setHeader('retry-after', retryAfter);
      // The provider or the user store could not be reached: the platform's fault, worth a retry later.
      const unreachable =
        !(error instanceof AuthError) || error.code === 'AUTH_MISCONFIGURED' || error.code === 'AUTH_PROVIDER_UNAVAILABLE';
      refuseSignIn(req, res, unreachable ? 'unavailable' : 'failed', transaction.returnTo, status, body);
      return;
    }

    /*
     * Never reuse, always replace (BETA-P0-014).
     *
     * A browser arriving at the callback with a session cookie already set gets
     * that session destroyed and a brand-new id. Without this, a session id
     * planted before sign-in — or the previous user's, on a shared lab machine —
     * stayed live alongside the new one. Done only after the new identity is
     * verified, so a failed callback cannot be used to sign somebody out.
     */
    const previous = deps.browser.cookieFrom(req.get('cookie'));
    if (previous) await deps.authSessions.destroy(previous);

    const created = await deps.authSessions.create(user.userId, deps.cookie.ttlSeconds);

    res.setHeader('set-cookie', [
      clearTx,
      serializeCookie(
        deps.cookie.name,
        created.cookieValue,
        cookieAttributes(deps.cookie, deps.cookie.ttlSeconds),
      ),
    ]);

    outcome('success');

    // The identity is never in the redirect URL. The browser learns who it is
    // by calling /auth/session with the cookie it just received.
    // Re-sanitised here, not only at /auth/login: the value came back out of a
    // cookie, and the redirect must not depend on the signing key never leaking.
    res.redirect(302, `${deps.appUrl}${safeReturnTo(transaction.returnTo)}`);
  }));

  // POST /auth/logout ------------------------------------------------------
  // POST, not GET: a GET logout can be triggered by any page that can make the
  // browser fetch an image, which is a cross-site request forgery that logs
  // people out. Combined with SameSite=Lax on the cookie, a cross-site POST
  // does not carry it at all.
  router.post('/logout', asyncRoute(async (req, res) => {
    const cookieValue = deps.browser.cookieFrom(req.get('cookie'));

    /*
     * Destroy the record first, then clear the cookie.
     *
     * In that order the session is dead even if the browser ignores the
     * `Set-Cookie` — clearing the cookie alone would leave a live session id in
     * every proxy log that saw it.
     */
    if (cookieValue) {
      await deps.authSessions.destroy(cookieValue);
    }
    res.setHeader('set-cookie', clearCookie(deps.cookie.name, cookieAttributes(deps.cookie)));

    let endSessionUrl: string | null = null;
    if (deps.client) {
      try {
        endSessionUrl = await deps.client.endSessionUrl(deps.appUrl);
      } catch {
        // Best effort. The local session is already gone, which is the part
        // this platform controls.
        endSessionUrl = null;
      }
    }

    sendOk(res, {
      signedOut: true,
      ...(endSessionUrl ? { endSessionUrl } : {}),
    });
  }));

  return router;
}

/**
 * Translate a sign-in failure into a response.
 *
 * Coarse on purpose, exactly as `oidc.ts` is: an unauthenticated caller learning
 * *which* step failed learns something about the configuration.
 */
function authErrorResponse(
  error: unknown,
  what: string,
): { status: number; body: ApiErrorBody; retryAfter?: string } {
  if (error instanceof AuthError) {
    const unavailable = error.code === 'AUTH_PROVIDER_UNAVAILABLE';
    return {
      status: error.code === 'AUTH_MISCONFIGURED' || unavailable ? 503 : 401,
      body: {
        code: error.code,
        message: error.message,
        ...(error.remediation
          ? { remediation: error.remediation }
          : unavailable
            ? { remediation: 'The sign-in service is not responding. Try again in a few minutes; if you are already signed in, you are not affected.' }
            : {}),
      },
      ...(unavailable ? { retryAfter: '60' } : {}),
    };
  }
  return {
    status: 401,
    body: {
      code: 'AUTH_INVALID_TOKEN',
      message: `Could not ${what}.`,
      remediation: 'Try signing in again.',
    },
  };
}
