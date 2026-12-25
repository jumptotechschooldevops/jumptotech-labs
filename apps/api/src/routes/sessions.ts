import type { SessionGuard } from '../auth/middleware.js';
/**
 * Session-scoped routes.
 *
 * ```text
 *   GET    /api/sessions                       the caller's OWN live sessions
 *   GET    /api/sessions/:sessionId            live status + countdowns
 *   POST   /api/sessions/:sessionId/terminal   a fresh terminal token (owner only)
 *   POST   /api/sessions/:sessionId/check      verify against THIS namespace
 *   POST   /api/sessions/:sessionId/reset      restore THIS namespace only
 *   POST   /api/sessions/:sessionId/activity   "Continue Lab" / terminal keepalive
 *   DELETE /api/sessions/:sessionId            End Lab
 * ```
 *
 * **Authorization.** Every route here goes through `sessionGuard`, which
 * resolves the session *and* proves the caller owns it in one step — so a
 * handler cannot hold a record it was not authorised for. Ownership is the
 * stored `ownerUserId` matched against the authenticated caller; possessing the
 * session id is worth nothing on its own, which is the point (PLATFORM-009).
 *
 * A caller asking about somebody else's session gets exactly what they get for
 * one that does not exist — 404. Distinguishing them would confirm the id is
 * real and turn guessing into enumeration.
 *
 * What was already true before identity existed, and is still true: the
 * namespace is never an input. It is looked up from the session record on every
 * request, so learning or guessing a namespace name grants nothing at all —
 * there is no route that accepts one.
 */
import { Router, type Request, type RequestHandler, type Response } from 'express';
import {
  SessionError,
  issueSessionToken,
  type AnsibleSandboxPort,
  type DockerEngineFactory,
  type KubernetesPort,
  type LabRegistry,
  type LabSession,
  type SessionManager,
  type WorkspacePort,
} from '@jumptotech/lab-orchestrator';
import { verifyLab } from '@jumptotech/verifier';
import type { ProgressService, StudentIdentityResolver } from '@jumptotech/progress';
import {
  silentLogger,
  type LAB_END_OUTCOMES,
  type LAB_RESET_OUTCOMES,
  type AuthMetrics,
  type CommonMetrics,
  type Logger,
  type SessionMetrics,
  type VerificationMetrics,
} from '@jumptotech/observability';
import type { ApiConfig } from '../config.js';
import { asyncRoute, sendError, sendOk } from '../http.js';
import { progressErrorResponse, resolveStudent } from '../identity.js';
import { record } from '../progress.js';
import { resolveTerminalWsBaseForClient } from '../public-origin.js';
import { toAttemptPayload } from './me.js';
import type { AccessControl } from '../access/entitlements.js';
import type { AuthAuditLogger } from '../auth/middleware.js';
import { recordSafely, type SessionEventInput, type SessionEventStore } from '../classroom/session-events.js';

/** The metric groups the browser-facing routers write to. */
export interface RouteMetrics {
  sessions: SessionMetrics;
  verification: VerificationMetrics;
  auth: AuthMetrics;
  common: CommonMetrics;
}

import { captureEvidence } from '../assignmentEvidence.js';
export interface SessionRoutesDeps {
  assignmentDb?: import('@jumptotech/progress').PostgresDatabase;
  registry: LabRegistry;
  sessions: SessionManager;
  /**
   * Resolves a session and proves the caller owns it.
   *
   * Required rather than optional: a router built without it would serve every
   * session to every caller, and that must not be expressible.
   */
  sessionGuard: SessionGuard;
  /**
   * Lab access (docs/commercial-access.md). Start Lab asks it directly; every
   * other lab-use route asks it through `sessionGuard`. Optional so existing
   * suites compose unchanged; absent means the `open` policy.
   */
  access?: AccessControl;
  /** The authorization audit line, for the refusals Start Lab makes itself. */
  authAudit?: AuthAuditLogger;
  k8s: KubernetesPort;
  engines?: DockerEngineFactory;
  /**
   * Reads one Ansible session's topology, for verification.
   *
   * Stateless with respect to sessions — every method takes the sandbox id —
   * so one port serves every Ansible session and none of them can name
   * another's containers.
   */
  ansible?: AnsibleSandboxPort;
  workspace?: WorkspacePort;
  config: ApiConfig;
  /**
   * Persistent learning state (PLATFORM-005).
   *
   * Every write here is addressed by the session id the caller already holds;
   * the attempt — and therefore the student — is resolved server-side. No route
   * on this router accepts an attempt id or a student id.
   */
  progress: ProgressService;
  identity: StudentIdentityResolver;
  /** False when history is in memory only. */
  durable: boolean;
  logger?: (message: string) => void;
  /**
   * Structured logging and metrics — PLATFORM-003.
   *
   * Separate from `logger` above, which stays the `(message: string) => void`
   * seam the best-effort bookkeeping paths already use. Both optional, so every
   * existing test composes these routers unchanged.
   */
  obs?: Logger;
  metrics?: RouteMetrics;
  /**
   * The per-student budget for requests that create a sandbox (Start, Reset).
   * Optional so routers composed directly in tests need none.
   */
  sandboxWriteLimiter?: RequestHandler;
  /** The per-student budget for Check. Optional, like the one above. */
  checkLimiter?: RequestHandler;
  /**
   * What happened to each lab, for the classroom view (migration 008). Written
   * best-effort through `recordSafely`: a lost event never fails an operation.
   * Optional so routers composed directly in tests need none.
   */
  sessionEvents?: SessionEventStore;
}

/** Stand-in when no limiter is composed. */
export const noLimit: RequestHandler = (_req, _res, next) => next();

/** HTTP status for each session-domain error code. */
const STATUS_BY_CODE: Record<string, number> = {
  PROVIDER_UNAVAILABLE: 503,
  LAB_CAPACITY_REACHED: 503,
  LAB_LAUNCHES_PAUSED: 503,
  // The caller's own quota, not the platform being unavailable.
  STUDENT_SESSION_LIMIT_REACHED: 429,
  SESSION_NOT_FOUND: 404,
  SESSION_NOT_ACTIVE: 409,
  INVALID_SESSION_ID: 400,
  SESSION_PROVISION_FAILED: 503,
  SESSION_RESET_FAILED: 503,
  SESSION_CLEANUP_FAILED: 503,
  CREDENTIALS_UNAVAILABLE: 503,
};

export function sessionErrorResponse(
  res: Response,
  error: unknown,
  audience: 'student' | 'service' = 'student',
): void {
  if (error instanceof SessionError) {
    const forStudent = audience === 'student';
    const remediation = forStudent
      ? (STUDENT_REMEDIATION_BY_CODE[error.code] ?? error.remediation)
      : error.remediation;
    sendError(res, STATUS_BY_CODE[error.code] ?? 500, {
      code: error.code,
      message: forStudent ? studentMessage(error.code, error.message) : error.message,
      ...(remediation ? { remediation } : {}),
      ...(error.details ? { details: forStudent ? withoutProviderWords(error.details) : error.details } : {}),
    });
    return;
  }
  throw error;
}

/*
 * What a student is told when the failure is in the provider's own words.
 *
 * A failed provision, reset, teardown or credential mint carries the message
 * the container runtime, the runtime broker or the Kubernetes API produced —
 * `docker run` stderr, a daemon path, an API server URL and an internal
 * address. Those are for the operator, and the operator has them: the
 * session manager logs them (`session … FAILED: …`, `… DEGRADED: …`), the
 * session row keeps them for `ops sessions`, and the terminal service logs the
 * credential exchange's. The browser gets the code — which the web client
 * already turns into its own words (`apps/web/src/lib/errors.ts`) — and a
 * sentence of ours. Codes whose message the platform writes itself (capacity,
 * the student's own limit, a provider the catalog marks unavailable, with the
 * network-isolation gate's own reason) are unchanged.
 */
const STUDENT_MESSAGE_BY_CODE: Readonly<Record<string, string>> = {
  SESSION_PROVISION_FAILED: 'The lab environment could not be created. Anything that was started has been cleaned up.',
  PROVISION_FAILED: 'The lab environment could not be created.',
  SETUP_FAILED: 'The lab environment was created, but its starting state could not be set up.',
  SESSION_RESET_FAILED: 'The lab environment could not be rebuilt.',
  RESET_FAILED: 'The lab environment could not be rebuilt.',
  SESSION_CLEANUP_FAILED: 'The lab environment could not be removed yet.',
  DESTROY_FAILED: 'The lab environment is still shutting down.',
  CREDENTIALS_UNAVAILABLE: 'The terminal could not be given access to this lab environment.',
  ENVIRONMENT_UNREACHABLE: 'The lab environment could not be read, so nothing was checked.',
};

/*
 * A failed provision's remediation is the provider's too: "Rebuild the sandbox
 * image: npm run sandbox:build", "Check that Docker is running …", "Check the
 * setup files declared by …" — an operator's next step, which the operator
 * has in the log beside the failure. The student is told theirs.
 */
const STUDENT_REMEDIATION_BY_CODE: Readonly<Record<string, string>> = {
  SESSION_PROVISION_FAILED: 'Try again in a moment. If it keeps happening, tell your instructor.',
};

export function studentMessage(code: string | undefined, message: string): string {
  return (code && STUDENT_MESSAGE_BY_CODE[code]) ?? message;
}

/**
 * A failure's `details`, without the provider's words: each step keeps its id,
 * label, status and timing but not its `detail`, and an environment keeps its
 * state but not its `message`. The web client renders labels only.
 */
export function withoutProviderWords<T>(details: T): T {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return details;
  const out: Record<string, unknown> = { ...(details as Record<string, unknown>) };
  if (Array.isArray(out.steps)) {
    out.steps = out.steps.map((step) => {
      if (!step || typeof step !== 'object') return step;
      const { detail: _detail, ...rest } = step as Record<string, unknown>;
      return rest;
    });
  }
  if (out.environment && typeof out.environment === 'object' && !Array.isArray(out.environment)) {
    const { message: _message, ...rest } = out.environment as Record<string, unknown>;
    out.environment = rest;
  }
  return out as T;
}

/**
 * An environment as its student sees it: every field but `message`.
 *
 * `message` is the provider's account of the sandbox — a failed `inspect`'s
 * socket error with the broker's address, the Kubernetes API's own text, a
 * container or namespace name — and the web client renders `phase` only. The
 * operator reads the message from the provider directly (`ops sessions`, the
 * session manager's log).
 */
export function studentEnvironment<T extends { message?: string } | null | undefined>(environment: T): T {
  if (!environment || typeof environment !== 'object') return environment;
  const { message: _message, ...rest } = environment;
  return rest as T;
}

/**
 * A successful operation's steps. The platform's own notes on steps that went
 * well stay (the Docker daemon step's container budget); a step that failed on
 * the way to an overall success — a peer that would not delete, a network the
 * runtime refused — carries the runtime's text in `detail` exactly as a failed
 * operation's does, and loses it the same way.
 */
export function studentSteps<T extends readonly { status?: string; detail?: string }[]>(steps: T): T {
  return steps.map((step) => {
    if (step.status !== 'failed') return step;
    const { detail: _detail, ...rest } = step;
    return rest;
  }) as unknown as T;
}

/**
 * A session's `statusReason` as its student sees it. Platform-authored reasons
 * ("ended by student", "idle for more than 1200s") pass unchanged; the two that
 * embed a provider's message are cut to the platform's own words.
 */
function studentStatusReason(status: string, reason: string | undefined): string | undefined {
  if (!reason) return undefined;
  if (status === 'FAILED') return STUDENT_MESSAGE_BY_CODE.SESSION_PROVISION_FAILED;
  if (reason.startsWith('The last reset did not finish')) return 'The last reset did not finish.';
  return reason;
}

/**
 * The client-facing session shape.
 *
 * Deliberately excludes anything credential-shaped. The namespace is included
 * because the UI shows it in a developer panel and it is not a secret — it
 * grants nothing on its own — but no token, kubeconfig, or ServiceAccount
 * detail ever crosses this boundary.
 */
export function toSessionPayload(manager: SessionManager, session: LabSession) {
  const view = manager.view(session);
  return {
    sessionId: view.sessionId,
    labId: view.labId,
    status: view.status,
    /*
     * Which sandbox backend the session runs on, and the sandbox's own handle.
     *
     * `sandboxRef` is a developer detail shown in the terminal pane header, and
     * possessing it grants nothing: no endpoint accepts a sandbox reference as
     * input, and every operation resolves one from the session record. It is
     * derived from the session id through a keyed HMAC, so it cannot be
     * inverted back into the capability that does control the session.
     *
     * `namespace` is served only for Kubernetes sessions. A Linux session has
     * no namespace, and echoing the container name under that key would be a
     * lie the UI would then repeat.
     */
    provider: view.provider,
    sandboxKind: view.sandboxKind,
    sandboxRef: view.sandboxRef,
    ...(view.provider === 'kubernetes' ? { namespace: view.namespace } : {}),
    createdAt: view.createdAt,
    lastActivityAt: view.lastActivityAt,
    expiresAt: view.expiresAt,
    ...(view.endedAt ? { endedAt: view.endedAt } : {}),
    ...(view.statusReason ? { statusReason: studentStatusReason(view.status, view.statusReason) } : {}),
    secondsRemaining: view.secondsRemaining,
    secondsUntilIdle: view.secondsUntilIdle,
    idleWarning: view.idleWarning,
    idleTimeoutSeconds: view.idleTimeoutSeconds,
    warningSeconds: view.warningSeconds,
  };
}

/**
 * The terminal grant for one session: where the terminal lives and a token for it.
 *
 * Shared by Start Lab and by the resume route below, so there is exactly one
 * place that decides what a terminal token binds to. It binds the session id
 * *and* its owner — the terminal service presents `uid` back to the API, which
 * re-checks it against the live session record before releasing anything (see
 * `routes/internal.ts`) — and it never outlives the session it names.
 */
export function issueTerminalGrant(
  req: Request,
  config: ApiConfig,
  session: LabSession,
  ownerUserId: string,
): { url: string; token: string } {
  const { token } = issueSessionToken({
    sessionId: session.sessionId,
    ownerUserId,
    // Bound to the browser sign-in asking for it, so signing out ends it
    // (docs/authentication.md §3.6). Unset for a bearer caller.
    ...(req.authSessionId ? { authSessionId: req.authSessionId } : {}),
    labId: session.labId,
    namespace: session.namespace,
    secret: config.terminalSessionSecret,
    ttlSeconds: Math.min(
      config.terminalSessionTtlSeconds,
      Math.max(60, Math.ceil((Date.parse(session.expiresAt) - Date.now()) / 1000)),
    ),
  });
  return {
    url: resolveTerminalWsBaseForClient(req, {
      publicOrigin: config.publicOrigin,
      defaultTerminalWsUrl: config.terminalWsUrl,
    }),
    // Presented to the terminal service over the WebSocket handshake.
    token,
  };
}

export function createSessionRoutes(deps: SessionRoutesDeps): Router {
  const obs = deps.obs ?? silentLogger();

  /*
   * One Reset Lab or End Lab outcome, counted and logged the same way every
   * time — BETA-P0-018, mirroring `recordStart` in labs.ts. The provider-labelled
   * counter is for diagnosis; the outcome-only twin, zero-initialised, is what
   * the alerts read.
   */
  function recordReset(
    outcome: (typeof LAB_RESET_OUTCOMES)[number],
    fields: { provider?: string; labId?: string; sessionId?: string; code?: string; durationMs?: number; err?: unknown },
  ): void {
    if (fields.provider) deps.metrics?.sessions.labResets.inc({ provider: fields.provider, outcome });
    deps.metrics?.sessions.labResetOutcomes.inc({ outcome });
    obs[outcome === 'success' ? 'info' : 'warn'](
      outcome === 'success' ? 'lab.reset.succeeded' : 'lab.reset.failed',
      { ...fields, outcome },
    );
  }

  function recordEnd(
    outcome: (typeof LAB_END_OUTCOMES)[number],
    fields: { provider?: string; labId?: string; sessionId?: string; code?: string; durationMs?: number; err?: unknown },
  ): void {
    deps.metrics?.sessions.labEndOutcomes.inc({ outcome });
    obs[outcome === 'success' ? 'info' : 'warn'](
      outcome === 'success' ? 'lab.end.succeeded' : 'lab.end.failed',
      { ...fields, outcome },
    );
  }

  const { registry, sessions, k8s, engines, ansible, workspace, progress } = deps;
  const log = deps.logger ?? (() => undefined);
  const router = Router();

  /** One operation on a session, for the classroom view. Never throws. */
  const event = (session: LabSession, actorUserId: string, fields: Pick<SessionEventInput, 'operation' | 'outcome' | 'code' | 'durationMs'>) =>
    recordSafely(deps.sessionEvents, obs, {
      sessionId: session.sessionId,
      labId: session.labId,
      ...(session.ownerUserId ? { ownerUserId: session.ownerUserId } : {}),
      actorUserId,
      ...fields,
    });
  /*
   * Every session route goes through this.
   *
   * It resolves the session *and* proves the caller owns it, in one step, so a
   * handler cannot obtain the record without having been authorised for it —
   * the failure mode where a route looks up a session and forgets the check
   * simply has no shape here.
   */
  const guard = deps.sessionGuard;

  /**
   * Everything the verifier needs, scoped to one session.
   *
   * The sandbox and the session id both come from the stored session record,
   * never from the request — so a Docker check reads the requesting session's
   * own daemon and its own workspace, and there is no parameter that could
   * redirect it at somebody else's.
   */
  /**
   * The readers a check may use, built from the session record.
   *
   * Each is scoped to *this* session: the Kubernetes reader to its namespace,
   * the sandbox reader to its container, the Docker reader to its own daemon.
   * A correct Pod — or a correct file, or a correct container — in someone
   * else's environment is invisible here, and there is no request field
   * anywhere that could name another one.
   */
  function verificationTargets(session: LabSession) {
    const sandboxRef = session.sandboxRef ?? session.namespace;
    const sandboxPort = sessions.sandboxPort(session);
    return {
      ...(session.provider === 'kubernetes' ? { k8s } : {}),
      ...(sandboxPort ? { sandbox: sandboxPort } : {}),
      // The session id, not just the sandbox name: a brokered engine derives
      // the sandbox from the session and accepts no container name.
      ...(session.provider === 'docker' && engines
        ? { docker: engines.session(sandboxRef, session.sessionId) }
        : {}),
      // An Ansible lab is graded across its whole topology, so its reader is a
      // port over the session's containers rather than the single-sandbox one.
      ...(session.provider === 'ansible' && ansible ? { ansible } : {}),
      // A CI/CD lab reads the same sandbox as any container-backed track; the
      // CI/CD reader is what adds pipeline parsing and task running on top.
      ...(session.provider === 'cicd' && sandboxPort ? { cicd: sandboxPort } : {}),
      ...(workspace ? { workspace: { port: workspace, sessionId: session.sessionId } } : {}),
    };
  }

  // GET /api/sessions -------------------------------------------------------
  /*
   * The caller's own live sessions — the "Continue lab" read.
   *
   * Without it a running lab was reachable only from the page that started it:
   * a reload, a Back button or a second tab left the student holding a sandbox
   * they could not return to, while Start refused them with
   * STUDENT_SESSION_LIMIT_REACHED until the idle reaper released it.
   *
   * What it serves, and why that is safe:
   *
   *   - Only sessions whose stored owner *is* the authenticated caller. There is
   *     no parameter: nobody can ask about anyone else, and an unowned
   *     (pre-authentication) session matches no caller at all. The role
   *     exceptions in `policy.ts` do not apply here — this is "mine", not
   *     "a session I may look at".
   *   - Only occupying sessions (CREATING … ENDING). Finished history belongs to
   *     `/api/me/attempts`, which deliberately carries no session id.
   *   - The same payload Start Lab already returned to this caller, minus any
   *     terminal token — that is a separate, owner-guarded POST below.
   *   - The caller's own quota, never the platform's occupancy: how busy other
   *     students are is not something a student needs to know.
   */
  router.get('/', asyncRoute(async (req, res) => {
    const user = req.user;
    if (!user) {
      sendError(res, 401, { code: 'AUTH_REQUIRED', message: 'This request requires authentication.' });
      return;
    }

    // The caller's own, asked for as such: the store answers from the owner
    // index rather than handing back every student's live session to filter.
    const mine = await sessions.listOccupyingForOwner(user.userId);

    const entries = await Promise.all(
      mine.map(async (session) => {
        const attempt = await record(log, 'read attempt', () =>
          progress.attemptForSession(session.sessionId),
        );
        let labTitle = session.labId;
        try {
          labTitle = registry.get(session.labId).title;
        } catch {
          // A lab removed from the catalog while a session of it still runs.
        }
        return {
          session: toSessionPayload(sessions, session),
          labTitle,
          ...(attempt ? { attempt: toAttemptPayload(attempt, registry) } : {}),
        };
      }),
    );

    sendOk(res, {
      sessions: entries,
      count: entries.length,
      limits: {
        maxActiveSessionsPerStudent: deps.config.lifetimes.maxActiveSessionsPerStudent ?? null,
        // The deadlines every lab runs under, so a lab page can say so before
        // Start rather than call a 60-minute estimate "not a deadline".
        maxSessionMinutes: Math.floor(deps.config.lifetimes.maxSessionSeconds / 60),
        idleTimeoutMinutes: Math.floor(deps.config.lifetimes.idleTimeoutSeconds / 60),
      },
    });
  }));

  // GET /api/sessions/:sessionId -------------------------------------------
  // Polling this deliberately does NOT count as activity: an abandoned browser
  // tab must not be able to keep a sandbox alive forever.
  router.get('/:sessionId', asyncRoute(async (req, res) => {
    const allowed = await guard(req, res, 'session:read');
    if (!allowed) return;
    const { session } = allowed;

    let environment = null;
    if (session.status === 'ACTIVE' || session.status === 'RESETTING') {
      environment = await sessions.status(session);
    }

    sendOk(res, { session: toSessionPayload(sessions, session), environment: studentEnvironment(environment) });
  }));

  // POST /api/sessions/:sessionId/terminal ---------------------------------
  /*
   * A fresh terminal token for a session the caller owns.
   *
   * The token Start Lab returned lives only in the page that received it. A
   * reload loses it, and so does a token that simply reached its TTL while the
   * session is still running. This re-issues exactly what Start issued — same
   * binding, same TTL rule, same helper — and nothing more:
   *
   *   - `session:terminal` is an owner-only action for every role, so an
   *     instructor or admin who may *read* a session still cannot attach to it.
   *   - Only an ACTIVE session gets one. The terminal service would refuse any
   *     other state anyway; refusing here says why.
   *   - It is a POST, so it passes the origin guard like every other write.
   *   - It does not count as activity: attaching a terminal is not work, and
   *     must not keep an abandoned sandbox alive.
   */
  router.post('/:sessionId/terminal', asyncRoute(async (req, res) => {
    const allowed = await guard(req, res, 'session:terminal');
    if (!allowed) return;
    try {
      const { session } = await sessions.requireActive(allowed.session.sessionId);
      sendOk(res, {
        session: toSessionPayload(sessions, session),
        terminal: issueTerminalGrant(req, deps.config, session, allowed.user.userId),
      });
    } catch (error) {
      sessionErrorResponse(res, error);
    }
  }));

  // POST /api/sessions/:sessionId/activity ---------------------------------
  // Backs the "Continue Lab" button. It moves the idle deadline only; the
  // absolute deadline is untouched, so this can never extend a lab forever.
  router.post('/:sessionId/activity', asyncRoute(async (req, res) => {
    const allowed = await guard(req, res, 'session:activity');
    if (!allowed) return;
    try {
      const { session } = allowed;
      const updated = (await sessions.touch(session.sessionId, 'continue')) ?? session;
      sendOk(res, { session: toSessionPayload(sessions, updated) });
    } catch (error) {
      sessionErrorResponse(res, error);
    }
  }));

  /*
   * Sessions with a verification running right now.
   *
   * A check is the most expensive thing a student can ask for: one Check can
   * be dozens of reads against a sandbox, and it runs in this process. Nothing
   * stopped one student firing a hundred at once against the same session,
   * which multiplies that work for no result a second check could change —
   * the browser never does it (Verify is disabled while one runs), so a
   * concurrent second check on one session is refused rather than queued.
   * Per process: the private beta runs one API instance.
   */
  const checksInFlight = new Set<string>();

  // POST /api/sessions/:sessionId/check ------------------------------------
  router.post('/:sessionId/check', deps.checkLimiter ?? noLimit, asyncRoute(async (req, res) => {
    const allowed = await guard(req, res, 'session:check');
    if (!allowed) return;
    let session: LabSession;
    try {
      ({ session } = await sessions.requireActive(req.params.sessionId));
    } catch (error) {
      await event(allowed.session, allowed.user.userId, {
        operation: 'check',
        outcome: 'refused',
        code: error instanceof SessionError ? error.code : 'INTERNAL_ERROR',
      });
      sessionErrorResponse(res, error);
      return;
    }

    if (checksInFlight.has(session.sessionId)) {
      sendError(res, 409, {
        code: 'CHECK_IN_PROGRESS',
        message: 'A check of this lab is already running.',
        remediation: 'Wait for it to finish, then check again.',
      });
      return;
    }
    checksInFlight.add(session.sessionId);
    const checkStartedAt = Date.now();
    try {
      await runCheck(req, res, session, allowed.user.userId);
    } catch (error) {
      // Nothing graded: the platform broke under the check. The central
      // handler answers 500; the classroom sees a Check that errored.
      await event(session, allowed.user.userId, {
        operation: 'check',
        outcome: 'error',
        code: 'INTERNAL_ERROR',
        durationMs: Date.now() - checkStartedAt,
      });
      throw error;
    } finally {
      checksInFlight.delete(session.sessionId);
    }
  }));

  async function runCheck(req: Request, res: Response, session: LabSession, actorUserId: string): Promise<void> {
    const lab = registry.get(session.labId);
    // Checking is activity from the moment it starts: stamped only when it
    // finished, a check that ran across the idle deadline could be expired by
    // the reaper under it. The read-back after verifying stays the fence.
    await sessions.touch(session.sessionId, 'check');
    const verifyStartedAt = Date.now();
    const result = await verifyLab({
      lab,
      namespace: session.sandboxRef ?? session.namespace,
      ...verificationTargets(session),
    });
    // Also the read-back of the row as it is now: `touch` returns it either way.
    const now = await sessions.touch(session.sessionId, 'check');

    /*
     * Was the sandbox this check read still the session's, unchanged, when it
     * finished?
     *
     * A check is dozens of reads over seconds, and it holds no claim: a Reset
     * or an End can start while it runs. It then graded a sandbox being purged,
     * rebuilt or destroyed — a "must not exist" requirement passes against a
     * half-deleted namespace — and recorded that verdict on the attempt,
     * including PASSED on an attempt End had already closed.
     *
     * Every status change stamps `statusChangedAt`, activity never does, so an
     * ACTIVE row still carrying the stamp the check started from has not been
     * reset, degraded or claimed by a teardown in between. Anything else is
     * discarded unrecorded, and the student is asked to check again.
     */
    if (!now || now.status !== 'ACTIVE' || now.statusChangedAt !== session.statusChangedAt) {
      obs.warn('verify.discarded', {
        sessionId: session.sessionId,
        labId: lab.id,
        track: lab.track,
        provider: session.provider,
        durationMs: Date.now() - verifyStartedAt,
        // What the session had become: RESETTING, DEGRADED, ENDING, … or gone.
        reason: now?.status ?? 'removed',
      });
      await event(session, actorUserId, {
        operation: 'check',
        outcome: 'refused',
        code: 'SESSION_CHANGED_DURING_CHECK',
        durationMs: Date.now() - verifyStartedAt,
      });
      sendError(res, 409, {
        code: 'SESSION_NOT_ACTIVE',
        message: 'The lab environment changed while it was being checked, so that result was not recorded.',
        remediation: 'Wait until the environment shows as Ready, then check again.',
        ...(now ? { details: { status: now.status } } : {}),
      });
      return;
    }

    /*
     * `pass`, `fail` and `error` are three different things, and collapsing any
     * two of them makes the metric useless.
     *
     * `fail` is a student who has not finished yet — the single most normal
     * event in the product. `error` is the environment being unreadable, which
     * is an outage. An alert on "not passed" would page somebody every time a
     * class starts; the alert is on `error` alone.
     */
    const verdict = result.error ? 'error' : result.passed ? 'pass' : 'fail';
    await event(session, actorUserId, {
      operation: 'check',
      outcome: verdict,
      ...(result.error ? { code: result.error.code } : {}),
      durationMs: Date.now() - verifyStartedAt,
    });
    deps.metrics?.verification.checks.inc({
      track: lab.track,
      lab_id: lab.id,
      result: verdict,
    });
    deps.metrics?.verification.duration.observe(
      { track: lab.track, provider: session.provider },
      (Date.now() - verifyStartedAt) / 1000,
    );
    /*
     * Per requirement *type*, not per lab.
     *
     * One broken handler shows up as a scattering of unrelated labs failing;
     * only this dimension names the actual culprit. `verifyRequirements`
     * returns checks in the order of `lab.requirements`, so the type comes from
     * there — `CheckResult` deliberately carries the student-facing label
     * rather than the internal type.
     */
    const requirements = lab.requirements as readonly { type: string }[];
    result.checks.forEach((check, index) => {
      const type = requirements[index]?.type;
      if (!type) return;
      deps.metrics?.verification.requirements.inc({
        requirement_type: type,
        result: check.status,
      });
    });

    obs[result.error ? 'error' : 'info'](
      result.error ? 'verify.errored' : result.passed ? 'verify.passed' : 'verify.failed',
      {
        sessionId: session.sessionId,
        labId: lab.id,
        track: lab.track,
        provider: session.provider,
        result: verdict,
        durationMs: Date.now() - verifyStartedAt,
        ...(result.error ? { code: result.error.code } : {}),
      },
      // The provider's words stay here; the student is told ours.
      ...(result.error ? [`verification could not read the environment: ${result.error.message}`] : []),
    );

    if (result.error) {
      deps.metrics?.verification.errors.inc({ code: result.error.code });
      // The environment could not be read, so no check actually happened —
      // recording one would inflate `check_count` with a cluster outage.
      sendError(res, 503, {
        code: result.error.code,
        message: studentMessage(result.error.code, result.error.message),
        remediation: 'Start the lab environment before checking your solution.',
        details: { checks: result.checks },
      });
      return;
    }

    /*
     * Persist the check, and the completion if this was the passing one.
     *
     * Wrapped in `record`: a bookkeeping failure must not turn a successful
     * verification into an error for the student. The attempt is resolved from
     * the session, and a repeated PASS updates nothing — the store decides that,
     * not this route.
     */
    let outcome = await record(log, 'record check', () =>
      progress.recordCheck(session.sessionId, result.passed),
    );

    /*
     * No attempt is bound to this session. Start records one best-effort, so a
     * progress store that blipped during Start (or failed only the bind) left
     * the lab running with nothing to record against — and without this, every
     * later Check answers "could not be saved" for the rest of the lab, however
     * often the student presses Verify, and a pass is lost for good. Open and
     * bind the attempt now. Only the owner can check (`session:check`), so the
     * student is resolved exactly as Start resolved it.
     */
    if (outcome === null) {
      outcome = await record(log, 'open missing attempt', async () => {
        const student = resolveStudent(deps.identity, req);
        const opened = await progress.startAttempt({
          studentId: student.studentId,
          labId: lab.id,
          track: lab.track,
          identitySource: student.source,
        });
        await progress.bindSession(opened.attemptId, session.sessionId);
        log(`opened missing attempt ${opened.attemptId} for session ${session.sessionId} at check`);
        return progress.recordCheck(session.sessionId, result.passed);
      });
    }

    if (deps.assignmentDb && outcome?.newlyCompleted && result.passed && lab.track === 'cybersecurity') {
      const db = deps.assignmentDb;
      const attemptId = outcome.attempt.attemptId;
      await record(log, 'record assignment evidence', () =>
        captureEvidence(db, lab, attemptId, session.sessionId, result.checks));
    }

    // A failing lab is a successful *check*: HTTP 200 with passed:false.
    sendOk(res, {
      ...result,
      session: toSessionPayload(sessions, now),
      ...(outcome
        ? {
            attempt: toAttemptPayload(outcome.attempt, registry),
            /** True only for the check that first completed this attempt. */
            newlyCompleted: outcome.newlyCompleted,
          }
        : {}),
    });
  }

  // POST /api/sessions/:sessionId/hints -------------------------------------
  // Records that a hint was revealed. Idempotent per (attempt, hint level): a
  // replayed request returns the original record rather than counting twice.
  router.post('/:sessionId/hints', asyncRoute(async (req, res) => {
    const permitted = await guard(req, res, 'session:hint');
    if (!permitted) return;
    let session: LabSession;
    try {
      session = await sessions.require(req.params.sessionId);
    } catch (error) {
      sessionErrorResponse(res, error);
      return;
    }

    const body = (req.body ?? {}) as { level?: unknown };
    let outcome;
    try {
      outcome = await progress.recordHint(session.sessionId, body.level as number);
    } catch (error) {
      if (progressErrorResponse(res, error)) return;
      // The store is unavailable. Revealing a hint still worked in the browser;
      // saying otherwise would be a worse lie than losing the record.
      obs.warn('progress.write_failed', { operation: 'recordHint', err: error });
      sendOk(res, { recorded: false, persisted: false, revealedCount: null });
      return;
    }

    if (!outcome) {
      // No attempt for this session (started before progress existed, or the
      // attempt could not be written). Nothing to record; not an error.
      sendOk(res, { recorded: false, persisted: false, revealedCount: null });
      return;
    }

    sendOk(res, {
      recorded: outcome.recorded,
      persisted: true,
      hint: { level: outcome.usage.hintIndex, revealedAt: outcome.usage.revealedAt },
      revealedCount: outcome.revealedCount,
    });
  }));

  // POST /api/sessions/:sessionId/reset ------------------------------------
  router.post('/:sessionId/reset', deps.sandboxWriteLimiter ?? noLimit, asyncRoute(async (req, res) => {
    const allowed = await guard(req, res, 'session:reset');
    if (!allowed) return;
    const resetStartedAt = Date.now();
    try {
      const { session, result } = await sessions.reset(String(req.params.sessionId));
      await event(session, allowed.user.userId, {
        operation: 'reset',
        outcome: result.ok ? 'ok' : 'failed',
        ...(result.ok ? {} : { code: result.error?.code ?? 'RESET_FAILED' }),
        durationMs: Date.now() - resetStartedAt,
      });
      recordReset(result.ok ? 'success' : 'failed', {
        provider: session.provider,
        labId: session.labId,
        sessionId: session.sessionId,
        ...(result.error?.code ? { code: result.error.code } : {}),
      });
      if (!result.ok) {
        // The session is DEGRADED now: never reported as a working lab, and
        // recoverable by the two things the student can actually do.
        sendError(res, 503, {
          code: result.error?.code ?? 'RESET_FAILED',
          // Whatever the provider's code, its message is its own words.
          message: STUDENT_MESSAGE_BY_CODE.RESET_FAILED!,
          remediation:
            'The environment could not be rebuilt and cannot be used as it is. Reset the lab to try again, or End Lab to release it.',
          details: withoutProviderWords({
            steps: result.steps,
            removed: result.removed,
            session: toSessionPayload(sessions, session),
          }),
        });
        return;
      }

      /*
       * A reset wipes the sandbox, never the record.
       *
       * `reset_count` goes up; the attempt, its checks, and any completion it
       * already earned stay exactly as they were. That asymmetry is the whole
       * point of keeping learning state outside the sandbox.
       */
      const attempt = await record(log, 'record reset', () =>
        progress.recordReset(session.sessionId),
      );

      sendOk(res, {
        message: 'Lab reset successfully.',
        ...(attempt ? { attempt: toAttemptPayload(attempt, registry) } : {}),
        removed: result.removed,
        restored: result.restored,
        steps: studentSteps(result.steps),
        environment: studentEnvironment(result.environment),
        session: toSessionPayload(sessions, session),
        /** Tells the UI it is safe to clear the terminal scrollback. */
        clearTerminal: true,
        /*
         * Container-backed providers reset by replacing the sandbox, which
         * necessarily ends the `docker exec` the student's shell was running.
         * The UI reconnects rather than leaving a dead terminal on screen.
         * A Kubernetes reset keeps the namespace and the shell, so it does not
         * ask for this.
         */
        reconnectTerminal: session.sandboxKind === 'container',
      });
    } catch (error) {
      // SESSION_RESET_FAILED is a reset that ran and did not finish; every other
      // session-domain error refused it before any runtime work.
      const code = error instanceof SessionError ? error.code : undefined;
      // Which session, and why, on the operator's line too — not only on the
      // classroom event. Without them a thrown SESSION_RESET_FAILED logged a
      // bare code that no Support ID could find. `provider` stays off: here it
      // would also start counting refusals in the per-provider reset series.
      recordReset(code === undefined || code === 'SESSION_RESET_FAILED' ? 'failed' : 'rejected', {
        labId: allowed.session.labId,
        sessionId: allowed.session.sessionId,
        ...(code ? { code } : {}),
        durationMs: Date.now() - resetStartedAt,
        err: error,
      });
      await event(allowed.session, allowed.user.userId, {
        operation: 'reset',
        outcome: code === undefined || code === 'SESSION_RESET_FAILED' ? 'failed' : 'refused',
        code: code ?? 'INTERNAL_ERROR',
        durationMs: Date.now() - resetStartedAt,
      });
      sessionErrorResponse(res, error);
    }
  }));

  // DELETE /api/sessions/:sessionId ----------------------------------------
  // End Lab: terminate the terminal, delete the namespace, release the slot.
  //
  // The *attempt* is closed by the session manager's lifecycle listener, not
  // here — see apps/api/src/progress.ts. Ending a lab and the reaper expiring
  // one therefore travel the same path and cannot record different things.
  // Nothing is deleted from history either way.
  router.delete('/:sessionId', asyncRoute(async (req, res) => {
    const allowed = await guard(req, res, 'session:end');
    if (!allowed) return;
    const endStartedAt = Date.now();
    try {
      const { session, destroy } = await sessions.end(String(req.params.sessionId));
      // `pending`: the sandbox is not confirmed gone yet. The reaper finishes
      // it, and the cleanup event that follows says when.
      await event(session, allowed.user.userId, {
        operation: 'end',
        outcome: destroy.namespaceGone ? 'ok' : 'pending',
        ...(destroy.error?.code ? { code: destroy.error.code } : {}),
        durationMs: Date.now() - endStartedAt,
      });
      recordEnd(destroy.namespaceGone ? 'success' : 'pending', {
        provider: session.provider,
        labId: session.labId,
        sessionId: session.sessionId,
        ...(destroy.error?.code ? { code: destroy.error.code } : {}),
      });
      if (!destroy.namespaceGone) {
        sendError(res, 503, {
          // Always DESTROY_FAILED to the student. The provider's own code
          // (ENVIRONMENT_UNREACHABLE, PROVIDER_UNAVAILABLE) is in the event and
          // the metric above; sent here, the web reads it as a Verify failure
          // or a track outage and tells a student who pressed End to act.
          code: 'DESTROY_FAILED',
          message: STUDENT_MESSAGE_BY_CODE.DESTROY_FAILED!,
          // No time is promised: the reaper finishes an unfinished End after a
          // grace period and then retries every sweep until the provider
          // confirms the sandbox is gone, which it cannot bound.
          remediation:
            'Cleanup keeps retrying automatically in the background. You do not need to press End Lab again.',
          details: withoutProviderWords({ steps: destroy.steps, session: toSessionPayload(sessions, session) }),
        });
        return;
      }

      // Read back the closed attempt so the UI can show the outcome that was
      // actually persisted rather than inferring one from the session status.
      const attempt = await record(log, 'read attempt', () =>
        progress.attemptForSession(session.sessionId),
      );

      sendOk(res, {
        message: 'Lab environment released.',
        session: toSessionPayload(sessions, session),
        ...(attempt ? { attempt: toAttemptPayload(attempt, registry) } : {}),
        steps: studentSteps(destroy.steps),
      });
    } catch (error) {
      const code = error instanceof SessionError ? error.code : undefined;
      recordEnd(code === undefined ? 'failed' : 'rejected', {
        provider: allowed.session.provider,
        labId: allowed.session.labId,
        sessionId: allowed.session.sessionId,
        ...(code ? { code } : {}),
        durationMs: Date.now() - endStartedAt,
        err: error,
      });
      await event(allowed.session, allowed.user.userId, {
        operation: 'end',
        outcome: code === undefined ? 'failed' : 'refused',
        code: code ?? 'INTERNAL_ERROR',
        durationMs: Date.now() - endStartedAt,
      });
      sessionErrorResponse(res, error);
    }
  }));

  return router;
}
