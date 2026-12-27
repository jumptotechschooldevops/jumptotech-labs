import { DEFAULT_TERRAFORM_ROLLOUT, ROLLOUT_REASON } from '../access/terraform-rollout.js';
/**
 * Lab catalog + Start Lab.
 *
 * Security note: none of these endpoints execute student-supplied commands.
 * `POST /:id/start` provisions an isolated session sandbox and mints a
 * short-lived terminal session token bound to that session; the actual shell
 * lives behind the separate terminal WebSocket service, which verifies the
 * token and resolves credentials from the session id inside it.
 *
 * Everything that acts on a *running* environment (check, reset, activity, end)
 * lives under `/api/sessions/:sessionId` instead — see `sessions.ts`. That
 * split is the PLATFORM-002 change: an operation is addressed by the session
 * that owns the sandbox, never by the lab id, because two students on the same
 * lab now have two different sandboxes.
 */
import { Router, type Request, type Response } from 'express';
import {
  InvalidLabIdError,
  LabNotFoundError,
  SessionError,
  assertValidLabId,
  titleCase,
  type LabRegistry,
  type LoadedLabDefinition,
  type SessionManager,
} from '@jumptotech/lab-orchestrator';
import { silentLogger } from '@jumptotech/observability';
import type { LabAttempt } from '@jumptotech/progress';
import { asyncRoute, sendError, sendOk } from '../http.js';
import { progressErrorResponse, resolveStudent } from '../identity.js';
import { record } from '../progress.js';
import { toAttemptPayload } from './me.js';
import { accessRefusalBody, refusalState } from '../access/entitlements.js';
import { requestId } from '../auth/middleware.js';
import { recordSafely, type SessionEventInput } from '../classroom/session-events.js';
import {
  issueTerminalGrant,
  noLimit,
  sessionErrorResponse,
  studentEnvironment,
  studentMessage,
  studentSteps,
  toSessionPayload,
  type SessionRoutesDeps,
} from './sessions.js';

/**
 * Public, student-safe shape of a lab.
 *
 * Everything the UI renders comes from lab.yaml. Three things are deliberately
 * *not* projected, because a student could otherwise read the answer before
 * starting:
 *
 *   - `setup`, which for a troubleshooting lab is the injected fault itself;
 *   - `reset`, an internal purge policy;
 *   - the requirement objects, whose fields (expected image, expected
 *     selector, expected schedule) are the solution in machine-readable form.
 *
 * Requirements are flattened to their `label` — the schema makes that label
 * mandatory precisely so this projection never has to fall back to a raw
 * requirement type.
 */
export function toLabDetail(def: LoadedLabDefinition, registry?: LabRegistry) {
  return {
    id: def.id,
    slug: def.slug,
    title: def.title,
    track: def.track,
    topic: def.topic,
    topicTitle: titleCase(def.topic),
    difficulty: def.difficulty,
    level: def.level,
    gradingMode: def.grading_mode,
    durationMinutes: def.duration_minutes,
    environment: { provider: def.environment.provider, isolation: def.environment.isolation },
    ...(def.story ? { story: def.story } : {}),
    objectives: def.objectives,
    task: { summary: def.task.summary, description: def.task.description },
    // Student-facing checklist, derived from the same requirements the verifier
    // executes — so the UI and the verifier can never drift apart.
    requirements: def.requirements.map((r) => r.label ?? r.type),
    hints: def.hints,
    references: def.references,
    skills: def.skills,
    certifications: def.certification
      .filter((c) => c.relevant)
      .map((c) => ({ certification: c.certification, domains: c.domains })),
    prerequisites: registry
      ? registry.prerequisitesOf(def)
      : def.prerequisites.map((id) => ({ id, title: id, available: false })),
    /**
     * Prerequisites are advisory in PLATFORM-003.
     *
     * There are no authenticated users and no stored progress yet, so nothing
     * is enforced per student. This flag is served explicitly rather than left
     * implicit, so the UI states the truth instead of implying a gate that
     * does not exist.
     */
    prerequisitesEnforced: false,
    /** True when the lab seeds resources the student starts from. */
    hasSetup: def.setup.manifests.length > 0,
  };
}

/**
 * Read catalog filters from the query string.
 *
 * Only known keys are honoured and each is length-capped, so a filter can
 * never become an unbounded string that reaches the registry.
 */
export function readFilter(req: Request): {
  track?: string;
  topic?: string;
  difficulty?: string;
  level?: string;
  q?: string;
} {
  const read = (key: string): string | undefined => {
    const raw = req.query[key];
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim().slice(0, 64);
    return trimmed.length > 0 ? trimmed : undefined;
  };

  return {
    ...(read('track') !== undefined ? { track: read('track')! } : {}),
    ...(read('topic') !== undefined ? { topic: read('topic')! } : {}),
    ...(read('difficulty') !== undefined ? { difficulty: read('difficulty')! } : {}),
    ...(read('level') !== undefined ? { level: read('level')! } : {}),
    ...(read('q') !== undefined ? { q: read('q')! } : {}),
  };
}

/**
 * Provider readiness, keyed by provider id.
 *
 * The catalog's honesty rule: a lab is only offered as startable when the
 * backend that would run it can actually run it. A missing sandbox image, a
 * stopped Docker daemon, a cluster that is down, and a provider that is
 * deliberately architecture-only all produce the same shape — `available:
 * false` plus the real reason — so the UI never has to guess and never shows a
 * Start Lab button that was always going to fail.
 */
export type ProviderReadiness = Map<string, LabProviderReadiness>;

export interface LabProviderReadiness {
  provider: string;
  available: boolean;
  /** Why not, in words safe for a student: the probe's `studentReason`. */
  reason?: string;
}

/*
 * Every student's catalog read carries this. The probe's own `reason` is its
 * error text — "no container runtime is reachable (connect ECONNREFUSED
 * 172.18.0.5:2376 …)", a namespace, a daemon path — and its `remediation` is an
 * operator's command (`npm run sandbox:build`); both are for the log and `ops
 * status` (catalog.ts), and the web client never rendered either. A student
 * sees the probe's `studentReason` where it has one (the network-isolation
 * gate says it is a security refusal), and otherwise only that it is
 * unavailable.
 */
async function providerReadiness(sessions: SessionManager): Promise<ProviderReadiness> {
  const statuses = await sessions.providers.statuses();
  return new Map(
    statuses.map((status) => [
      status.providerId,
      {
        provider: status.providerId,
        available: status.available,
        ...(status.studentReason ? { reason: status.studentReason } : {}),
      },
    ]),
  );
}

function availabilityFor(provider: string, readiness: ProviderReadiness): LabProviderReadiness {
  return (
    readiness.get(provider) ?? {
      provider,
      available: false,
      reason: `no implementation is registered for the '${provider}' provider`,
    }
  );
}

/**
 * A track is startable when *any* of its labs' providers is.
 *
 * Tracks map to one provider today, but the catalog groups by track rather
 * than by provider, and a future track could mix them — so the readiness is
 * derived from the providers actually present in the track rather than assumed.
 */
function withTrackAvailability(
  track: { track: string; providers: string[] },
  readiness: ProviderReadiness,
) {
  const statuses = track.providers.map((provider) => availabilityFor(provider, readiness));
  const blocked = statuses.filter((status) => !status.available);
  return {
    ...track,
    availability: {
      available: statuses.some((status) => status.available),
      ...(blocked.length > 0 && blocked[0]?.reason ? { reason: blocked[0].reason } : {}),
    },
  };
}

/** Translate domain errors into HTTP responses. */
function handleDomainError(res: Response, error: unknown): boolean {
  if (error instanceof InvalidLabIdError) {
    sendError(res, 400, {
      code: 'INVALID_LAB_ID',
      message: error.message,
      remediation: 'Lab ids look like K8S-001.',
    });
    return true;
  }
  if (error instanceof LabNotFoundError) {
    sendError(res, 404, { code: 'LAB_NOT_FOUND', message: error.message });
    return true;
  }
  return false;
}

export function createLabRoutes(deps: SessionRoutesDeps): Router {
  const { registry, sessions, config, progress, identity } = deps;
  const log = deps.logger ?? (() => undefined);
  const obs = deps.obs ?? silentLogger();
  const router = Router();
  const rollout = deps.config.terraformRollout ?? DEFAULT_TERRAFORM_ROLLOUT;

  function labAvailability(lab: { id: string; track: string; provider: string },
                           readiness: ProviderReadiness, userId?: string): LabProviderReadiness {
    if (!rollout.permits(lab, userId)) {
      return { provider: lab.provider, available: false, reason: ROLLOUT_REASON };
    }
    return availabilityFor(lab.provider, readiness);
  }

  /** One Start, for the classroom view. Never throws. */
  const startEvent = (
    labId: string,
    ownerUserId: string | undefined,
    fields: Pick<SessionEventInput, 'outcome' | 'code' | 'durationMs' | 'sessionId'>,
  ) =>
    recordSafely(deps.sessionEvents, obs, {
      labId,
      ...(ownerUserId ? { ownerUserId, actorUserId: ownerUserId } : {}),
      operation: 'start',
      ...fields,
    });

  /** One Start Lab outcome, counted and logged the same way every time. */
  function recordStart(
    lab: { id: string; track: string; environment: { provider: string } },
    outcome: string,
    fields: { durationMs?: number; sessionId?: string; reason?: string; code?: string } = {},
  ): void {
    deps.metrics?.sessions.labStarts.inc({
      track: lab.track,
      lab_id: lab.id,
      provider: lab.environment.provider,
      outcome,
    });
    // The low-cardinality twin that the alerts read — see `labStartOutcomes`.
    deps.metrics?.sessions.labStartOutcomes.inc({ outcome });
    obs[outcome === 'success' ? 'info' : 'warn'](
      outcome === 'success' ? 'lab.start.succeeded' : 'lab.start.failed',
      {
        labId: lab.id,
        track: lab.track,
        provider: lab.environment.provider,
        outcome,
        ...fields,
      },
    );
  }

  /** Resolve `:id` → definition, replying with the right error if it fails. */
  function resolveLab(req: Request, res: Response): LoadedLabDefinition | null {
    try {
      const labId = assertValidLabId(req.params.id);
      return registry.get(labId);
    } catch (error) {
      if (handleDomainError(res, error)) return null;
      throw error;
    }
  }

  // GET /api/labs ----------------------------------------------------------
  // Optional filters: ?track= &topic= &difficulty= &level= &q=
  // Unknown filter values are not an error; they simply match nothing.
  router.get('/', asyncRoute(async (req, res) => {
    const labs = registry.list(readFilter(req));
    const readiness = await providerReadiness(sessions);
    sendOk(res, {
      labs: labs.map((lab) => ({
        ...lab, availability: labAvailability(lab, readiness, req.user?.userId),
      })),
      tracks: registry.tracks().map((track) => withTrackAvailability(track, readiness)),
      providers: [...readiness.values()],
      count: labs.length,
      prerequisitesEnforced: false,
    });
  }));

  // GET /api/labs/:id ------------------------------------------------------
  router.get('/:id', asyncRoute(async (req, res) => {
    const def = resolveLab(req, res);
    if (!def) return;
    if (!rollout.permits(def, req.user?.userId)) {
      sendError(res, 403, { code: 'LAB_ROLLOUT_DENIED', message: ROLLOUT_REASON });
      return;
    }
    const readiness = await providerReadiness(sessions);
    sendOk(res, {
      ...toLabDetail(def, registry),
      availability: labAvailability(
        { id: def.id, track: def.track, provider: def.environment.provider }, readiness, req.user?.userId,
      ),
    });
  }));

  // POST /api/labs/:id/start ----------------------------------------------
  router.post('/:id/start', deps.sandboxWriteLimiter ?? noLimit, asyncRoute(async (req, res) => {
    const def = resolveLab(req, res);
    if (!def) return;

    /*
     * The stop-launches switch. Refused before an attempt is opened or capacity
     * is counted, so a paused platform writes nothing and creates nothing; every
     * route that acts on a running session is unaffected.
     */
    if (deps.config.launchesPaused) {
      deps.obs?.info('lab.start.paused', { labId: def.id, code: 'LAB_LAUNCHES_PAUSED' });
      await startEvent(def.id, req.user?.userId, { outcome: 'refused', code: 'LAB_LAUNCHES_PAUSED' });
      sendError(res, 503, {
        code: 'LAB_LAUNCHES_PAUSED',
        message: 'Starting new labs is paused for maintenance.',
        remediation: 'Labs that are already running keep working. Try again later.',
      });
      return;
    }

    if (req.user && !rollout.permits(def, req.user.userId)) {
      recordStart(def, 'access_denied', { code: 'LAB_ROLLOUT_DENIED' });
      await startEvent(def.id, req.user.userId, { outcome: 'refused', code: 'LAB_ROLLOUT_DENIED' });
      sendError(res, 403, { code: 'LAB_ROLLOUT_DENIED', message: ROLLOUT_REASON });
      return;
    }

    let identityUsed: ReturnType<typeof resolveStudent>;
    try {
      identityUsed = resolveStudent(identity, req);
    } catch (error) {
      if (progressErrorResponse(res, error)) return;
      throw error;
    }

    /*
     * The session belongs to the authenticated caller, decided here.
     *
     * `req.user` was resolved from the Authorization header before this handler
     * ran. Nothing reads a body or query field, so a browser has no way to
     * start a lab on somebody else's behalf — there is no owner parameter to
     * send.
     */
    const owner = req.user;
    if (!owner) {
      recordStart(def, 'unauthorized');
      sendError(res, 401, {
        code: 'AUTH_REQUIRED',
        message: 'Starting a lab requires authentication.',
      });
      return;
    }

    /*
     * Signed in is not the same as entitled (docs/commercial-access.md).
     *
     * Refused before an attempt is opened or a slot is counted, like the pause
     * switch above: a student without access leaves no FAILED attempt and
     * takes no capacity. The reply names the state (NONE, EXPIRED, …) so the
     * page can say what to do; it never carries an operator's reason.
     */
    let sessionLimit: number | undefined;
    if (deps.access) {
      const entitled = await deps.access.decide(owner.userId, { track: def.track });
      if (!entitled.allowed) {
        const body = accessRefusalBody(entitled);
        recordStart(def, 'access_denied', { code: body.code });
        await startEvent(def.id, owner.userId, { outcome: 'refused', code: body.code });
        deps.authAudit?.({
          requestId: requestId(req),
          authenticatedUserId: owner.userId,
          action: 'session:start',
          authorizationResult: 'denied-access',
          accessState: refusalState(entitled),
          timestamp: new Date().toISOString(),
        });
        sendError(res, 403, body);
        return;
      }
      // A plan may lower how many labs this student runs at once; the session
      // manager still applies the deployment's own limits inside its lock.
      sessionLimit = entitled.sessionLimit;
    }

    /*
     * The attempt is opened once the session is admitted, *before* the sandbox
     * exists.
     *
     * That order is the architecture rule made executable: the attempt is the
     * parent of the session, not a footnote on it. A start that never gets an
     * environment still leaves an honest FAILED record, and the sandbox that
     * follows can be destroyed without taking anything with it.
     *
     * Not before admission. A start refused because the student already holds
     * a lab, the platform is full or the lab's substrate is down never became
     * an attempt, and opening one first left a FAILED row and an extra
     * `attempt_count` behind every refusal — a double-clicked Start, a retry
     * after a slow answer, a second tab — and marked a lab the student never
     * got into as in progress.
     *
     * Bound to the session in the same step, so an attempt is never left
     * without its session: if this process dies while the sandbox is being
     * built, the session's eventual teardown still closes it.
     *
     * It is best-effort on purpose. If the progress store is down the lab still
     * starts — the student loses the record, not the lesson.
     */
    let attempt: LabAttempt | undefined;
    // Known once the session is admitted, so a start that fails after that
    // point is recorded against the session the instructor can look up.
    let admittedSessionId: string | undefined;
    const openAttempt = async (session: { sessionId: string }): Promise<void> => {
      admittedSessionId = session.sessionId;
      const opened = await record(log, 'open attempt', () =>
        progress.startAttempt({
          studentId: identityUsed.studentId,
          labId: def.id,
          track: def.track,
          identitySource: identityUsed.source,
        }),
      );
      if (!opened) return;
      attempt =
        (await record(log, 'bind session to attempt', () =>
          progress.bindSession(opened.attemptId, session.sessionId),
        )) ?? opened;
    };

    const startedAt = Date.now();
    let started;
    try {
      started = await sessions.start(def.id, owner.userId, {
        onAdmitted: openAttempt,
        ...(sessionLimit !== undefined ? { ownerSessionLimit: sessionLimit } : {}),
      });
    } catch (error) {
      /*
       * The outcome label is a closed enum derived from the error *code*, never
       * from its message. A message is prose that changes with a reword; a code
       * is the contract, and it is what the dashboard's stacked panel is built
       * on.
       */
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: unknown }).code)
          : 'unknown';
      // Refused because this api is shutting down: nothing was admitted, like
      // the pause switch above, and like it not a start outcome.
      if (error instanceof SessionError && code === 'LAB_LAUNCHES_PAUSED') {
        deps.obs?.info('lab.start.paused', { labId: def.id, code, reason: 'process_stopping' });
        sessionErrorResponse(res, error);
        return;
      }
      /*
       * Anything that is not a session-domain refusal — the session store
       * throwing because PostgreSQL is gone, most of all — is `platform_error`,
       * not `provision_failed`: the sandbox substrate was never asked, and
       * sending the operator to RB-03 for a database outage costs the incident
       * its first ten minutes. The log line keeps the underlying `code`.
       */
      const outcome = !(error instanceof SessionError)
        ? 'platform_error'
        : code === 'LAB_CAPACITY_REACHED'
          ? 'capacity_reached'
          : code === 'STUDENT_SESSION_LIMIT_REACHED'
            ? 'student_limit_reached'
            : code === 'PROVIDER_UNAVAILABLE'
              ? 'provider_unavailable'
              : 'provision_failed';
      // The admitted session, when there was one, so the operator's line is
      // found by the Support ID the student reads out.
      recordStart(def, outcome, {
        durationMs: Date.now() - startedAt,
        code,
        ...(admittedSessionId ? { sessionId: admittedSessionId } : {}),
      });
      await startEvent(def.id, owner.userId, {
        // A refusal took no slot and built nothing; a failure was admitted and broke.
        outcome:
          outcome === 'capacity_reached' || outcome === 'student_limit_reached' || outcome === 'provider_unavailable'
            ? 'refused'
            : 'failed',
        code: error instanceof SessionError ? code : 'PLATFORM_ERROR',
        durationMs: Date.now() - startedAt,
        ...(admittedSessionId ? { sessionId: admittedSessionId } : {}),
      });
      // The sandbox never came up. Close the attempt honestly rather than
      // leaving a row that says the student is still working on it.
      const opened = attempt;
      if (opened) {
        await record(log, 'close failed attempt', () =>
          progress.failAttempt(
              opened.attemptId,
              // The student's history keeps the platform's words for why; the
              // provider's are in the session manager's log. Anything that is
              // not a session-domain error (a database driver's "connect
              // ECONNREFUSED <address>") has no words of ours, and is served to
              // the student by /api/me/attempts, so it gets a fixed sentence.
              error instanceof SessionError
                ? studentMessage(code, error.message)
                : 'The platform could not start the lab environment.',
          ),
        );
      }
      sessionErrorResponse(res, error);
      return;
    }

    /*
     * The token is bound to this session id *and* to its owner.
     *
     * The browser never sees the namespace as a credential, and never sees a
     * kubeconfig at all. Since PLATFORM-010 it also cannot use the token to
     * reach a session that stops being theirs: the terminal service presents
     * `uid` back to the API, which re-checks it against the live session record
     * before releasing anything — see `apps/api/src/routes/internal.ts`.
     */
    const terminal = issueTerminalGrant(req, config, started.session, owner.userId);

    recordStart(def, 'success', {
      durationMs: Date.now() - startedAt,
      sessionId: started.session.sessionId,
    });
    await startEvent(def.id, owner.userId, {
      outcome: 'ok',
      sessionId: started.session.sessionId,
      durationMs: Date.now() - startedAt,
    });

    sendOk(res, {
      session: toSessionPayload(sessions, started.session),
      ...(attempt ? { attempt: toAttemptPayload(attempt, registry) } : {}),
      environment: studentEnvironment(started.environment),
      steps: studentSteps(started.steps),
      terminal,
    });
  }));

  return router;
}
