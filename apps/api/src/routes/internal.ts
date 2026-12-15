/**
 * Internal service-to-service routes.
 *
 * Two endpoints, both called by the terminal service: it exchanges a session id
 * for the student's namespace-scoped kubeconfig, and it reports that the
 * student is typing (BETA-P0-005).
 *
 * ```text
 *   browser ──token──► terminal svc ──sid + service secret──► api
 *                                   ◄── kubeconfig (SA token, one namespace) ──
 * ```
 *
 * Why this exists rather than mounting a kubeconfig into the terminal
 * container: the mounted kubeconfig was the *cluster-admin* one. A student
 * shell must never hold it. Credentials are now minted per session, scoped to
 * one namespace, and expire with the session.
 *
 * Three properties this route must keep:
 *
 *   1. It is never reachable from the browser. It is not under `/api`, it is
 *      excluded from CORS, and it requires a shared service secret that the
 *      browser does not have.
 *   2. It takes a session id and returns credentials *for that session only* —
 *      it accepts no namespace, no ServiceAccount name, and no kubeconfig path.
 *   3. Its response is never logged.
 *   4. **It re-proves ownership** (PLATFORM-010). The caller must name the user
 *      the terminal token was minted for, and that name must still match the
 *      live session record. See below.
 */
import { Router, type Request, type Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import type { LabSession, SessionManager } from '@jumptotech/lab-orchestrator';
import type { ApiConfig } from '../config.js';
import { asyncRoute, sendError, sendOk } from '../http.js';
import { sessionErrorResponse } from './sessions.js';
import { accessRefusalBody, type AccessControl } from '../access/entitlements.js';
import type { AuthSessionStore } from '../auth/browser-session.js';
import { AuthError } from '../auth/identity.js';
import type { AdmissionPolicy } from '../auth/admission.js';
import type { UserRepository } from '../auth/users.js';

export interface InternalRoutesDeps {
  sessions: SessionManager;
  config: ApiConfig;
  /**
   * Lab access (docs/commercial-access.md). Optional so existing suites
   * compose unchanged; absent means the `open` policy.
   */
  access?: AccessControl;
  /**
   * Browser sign-ins, to re-check the one a terminal token was requested
   * under (docs/authentication.md §3.6). Absent: a token that names one is
   * refused, because its sign-in cannot be shown to be live.
   */
  authSessions?: Pick<AuthSessionStore, 'findLive'>;
  /**
   * Private-beta admission (docs/authentication.md §4.9), re-checked on
   * *every* terminal credential, activity and reconnect request — not only
   * ones that happen to carry an `asid` claim. Absent, like `access`, means
   * the open policy (admits everyone), so every existing test and
   * deployment that does not configure a private beta is unchanged.
   */
  admission?: AdmissionPolicy;
  /**
   * Looked up by `session.ownerUserId` to get the owner's *current* stored
   * email for the admission check above. Only `findById` is needed — this is
   * never used to create or modify an account. Required whenever `admission`
   * is in `allowlist` mode; see the fail-closed note at the call site.
   */
  users?: Pick<UserRepository, 'findById'>;
}

function secretsMatch(presented: unknown, expected: string): boolean {
  if (typeof presented !== 'string' || presented.length === 0) return false;
  const a = Buffer.from(presented);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createInternalRoutes(deps: InternalRoutesDeps): Router {
  const { sessions, config } = deps;
  const router = Router();

  router.use((req, res, next) => {
    if (!secretsMatch(req.get('x-internal-secret'), config.internalServiceSecret)) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'This endpoint is for internal service use only.',
      });
      return;
    }
    next();
  });

  /*
   * POST /internal/sessions/:sessionId/credentials
   *
   * ## The ownership re-check — PLATFORM-010
   *
   * Before this, a valid terminal-session HMAC was on its own sufficient to
   * obtain a session's terminal binding. Every REST route proved ownership
   * against the stored `ownerUserId`; this path proved only that a token had
   * been signed at some point. That asymmetry is the WebSocket bypass: the two
   * paths reach the same sandbox and only one of them checked.
   *
   * So the terminal service now sends the `uid` claim from the token it just
   * verified, and this route compares it with the *live* session record — the
   * same source of truth `authorize()` uses. Three consequences:
   *
   *   - a token for session A cannot be used to open session B, because the
   *     session id and the owner must agree with one stored row;
   *   - a token outlives neither its session's ownership nor the owner's
   *     account, so a leaked token stops working when either changes;
   *   - a request with no `ownerUserId` is refused rather than served, which is
   *     what makes an old token fail closed.
   *
   * The failure is 403 rather than 404: the caller is an authenticated internal
   * service, not a browser guessing ids, so there is no enumeration oracle to
   * protect and an operator debugging this needs the real reason.
   *
   * PLATFORM-004 generalised this from "hand back a kubeconfig" to "hand back
   * the terminal binding for whatever sandbox this session has". The response
   * is a closed, typed union — `kubernetes` or `container-exec` — and carries
   * no command line: the terminal service builds its own argv from the variant
   * after re-validating every field. So even a compromised API cannot talk the
   * terminal into running an arbitrary command.
   *
   * The Kubernetes variant keeps `kubeconfig` and `namespace` at the top level,
   * where they have always been, so nothing that already reads this changes.
   */
  router.post('/sessions/:sessionId/credentials', asyncRoute(async (req, res) => {
    try {
      const session = await requireOwnedSession(req, res);
      if (!session) return;

      const context = await sessions.getTerminalContext(session.sessionId);
      sendOk(res, context);
    } catch (error) {
      // Service to service: the terminal logs the provider's words and tells
      // the browser its own (services/terminal/src/server.ts).
      sessionErrorResponse(res, error, 'service');
    }
  }));

  /*
   * POST /internal/sessions/:sessionId/activity — BETA-P0-005
   *
   * The terminal service reports that a student typed. Without it a student
   * working only in the shell never moved `lastActivityAt`, and the reaper
   * collected an environment that was in active use.
   *
   * Same trust as the credential exchange, and deliberately the same check:
   * the service secret, then the owner claim from the verified token compared
   * with the live record. A token for session A therefore cannot move session
   * B's clock. The body carries nothing else — the time is the server's.
   */
  router.post('/sessions/:sessionId/activity', asyncRoute(async (req, res) => {
    try {
      const session = await requireOwnedSession(req, res);
      if (!session) return;

      const touched = await sessions.touchActivity(session.sessionId, 'terminal');
      sendOk(res, { recorded: touched !== null });
    } catch (error) {
      // Service to service: the terminal logs the provider's words and tells
      // the browser its own (services/terminal/src/server.ts).
      sessionErrorResponse(res, error, 'service');
    }
  }));

  /**
   * The session a terminal request names, if the owner it claims still owns it.
   *
   * Replies and returns `null` when the request names no owner or the wrong
   * one. An unknown or malformed session id throws a `SessionError`, which the
   * caller maps.
   */
  async function requireOwnedSession(req: Request, res: Response): Promise<LabSession | null> {
    const body = req.body as { ownerUserId?: unknown; authSession?: unknown } | undefined;
    const claimedOwner = body?.ownerUserId;

    if (typeof claimedOwner !== 'string' || claimedOwner.length === 0) {
      sendError(res, 400, {
        code: 'OWNER_REQUIRED',
        message: 'A terminal request must name the session owner it was issued for.',
        remediation:
          'Re-issue the terminal session token: tokens minted before ownership binding are not accepted.',
      });
      return null;
    }

    const session = await sessions.require(String(req.params.sessionId));

    /*
     * An unowned session is reachable by nobody, exactly as `policy.ts` says
     * for the HTTP path — including by a service holding a valid token.
     */
    if (!session.ownerUserId || session.ownerUserId !== claimedOwner) {
      sendError(res, 403, {
        code: 'SESSION_NOT_OWNED',
        message: 'That terminal token is not valid for this session.',
      });
      return null;
    }

    /*
     * Private-beta admission — re-checked here, unconditionally, on every
     * credential issuance, every reconnect, and every activity report.
     *
     * This runs regardless of whether the request carries an `asid` claim,
     * which is what closes the gap the HTTP-boundary check (PLATFORM-010's
     * `BrowserSessionAuthenticator`) left open: that check only re-proves
     * admission for cookie-authenticated callers hitting ordinary `/api/*`
     * routes. A bearer-started session's terminal token carries no `asid` at
     * all (see the comment below), so it was skipping every re-check this
     * route already did — cookie or bearer, admitted or since-revoked, made
     * no difference to the terminal path. Checking the *owner*, not the
     * credential kind, covers both uniformly.
     *
     * Fails closed: in `allowlist` mode, an owner account that cannot be
     * found (`deps.users` absent, or the row genuinely missing) is refused
     * exactly like a caller who fails the check — never treated as admitted
     * by default because admission "could not be verified".
     */
    if (deps.admission && deps.admission.mode !== 'open') {
      const owner = deps.users ? await deps.users.findById(session.ownerUserId) : null;
      if (!owner) {
        sendError(res, 401, {
          code: 'AUTH_NOT_ADMITTED',
          message: 'This account is not admitted to this deployment.',
        });
        return null;
      }
      try {
        deps.admission.assertSessionAdmitted(owner);
      } catch (error) {
        sendError(res, 401, {
          code: error instanceof AuthError ? error.code : 'AUTH_NOT_ADMITTED',
          message: 'This account is not admitted to this deployment.',
        });
        return null;
      }
    }

    /*
     * A terminal token does not outlive the sign-in it was requested under.
     *
     * The terminal service forwards the token's `asid` claim when it has one:
     * the stored id of the browser sign-in that asked for it. Signing out
     * deletes that record (so does `ops sign-out`, and expiry), and from then
     * on the token opens no shell and keeps none alive — the terminal closes a
     * socket whose activity report is refused. Before this, a token minted a
     * minute before sign-out kept opening shells for the rest of its hour.
     *
     * The sign-in must also still be the owner's: a record is only ever
     * created for one user, so a mismatch means a forged claim, and is refused
     * the same way. A token with no claim (a bearer caller's) skips this and
     * rests on the owner and access checks, as before.
     */
    const signIn = body?.authSession;
    if (signIn !== undefined) {
      const live =
        typeof signIn === 'string' && deps.authSessions ? await deps.authSessions.findLive(signIn) : null;
      if (!live || live.userId !== session.ownerUserId) {
        sendError(res, 401, {
          code: 'AUTH_SESSION_ENDED',
          message: 'The sign-in this terminal was opened under has ended.',
          remediation: 'Sign in again. Your lab is still running.',
        });
        return null;
      }
    }

    /*
     * A terminal token outlives nothing the browser routes would refuse.
     *
     * The token was minted while the owner had access; it is presented on
     * every attach and every reconnect, possibly long after that access was
     * suspended, revoked or ran out. Checking here, against the live
     * entitlement, is what makes a stale token open no new shell.
     */
    if (deps.access) {
      const entitled = await deps.access.decide(session.ownerUserId, { labId: session.labId });
      if (!entitled.allowed) {
        sendError(res, 403, accessRefusalBody(entitled));
        return null;
      }
    }
    return session;
  }

  return router;
}
