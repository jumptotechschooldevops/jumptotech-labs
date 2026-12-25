/**
 * Composition root.
 *
 * Assembles the object graph — registry, Kubernetes client, provider, session
 * manager, reaper — and starts the HTTP server. Everything that varies between
 * environments is decided here and nowhere else.
 */
import {
  InMemorySessionStore,
  PostgresSessionStore,
  LabRegistry,
  LearningPathCatalog,
  labSourceFromRegistry,
  learningPathsDirectory,
  SessionManager,
  SessionReaper,
} from '@jumptotech/lab-orchestrator';
import { buildIdentityResolver } from './auth/resolvers.js';
import { AdmissionPolicy } from './auth/admission.js';
import { authzDecisionLabels } from './auth/middleware.js';
import { buildSandboxComposition } from './composition.js';
import { OidcTokenVerifier } from './auth/oidc.js';
import { InMemoryUserRepository, PostgresUserRepository } from './auth/users.js';
import { buildBrowserSignIn } from './auth/browser-sign-in.js';
import { assertDurableStoresInProduction } from './auth/production-auth.js';
import {
  InMemoryAuthSessionStore,
  PostgresAuthSessionStore,
  type AuthSessionStore,
} from './auth/browser-session.js';
import { createApp } from './app.js';
import { expireDue, configuredCourse } from './certification/router.js';
import { loadConfig } from './config.js';
import {
  AbandonedAttemptSweeper,
  AttemptClosingListener,
  buildProgressRuntime,
} from './progress.js';
import { HttpTerminalControl, noopTerminalControl } from './terminal-control.js';
import { buildApiObservability, jwksFetchMetricHook, sessionMetricsHooks } from './observability.js';
import { installRuntimeCollectors } from './observability-collectors.js';
import { installOperationsCollectors } from './operations.js';
import { createOperatorHandler, startOperatorSocket } from './operator.js';
import {
  InMemorySessionEventStore,
  PostgresSessionEventStore,
  SESSION_EVENT_RETENTION_DAYS,
  type SessionEventStore,
} from './classroom/session-events.js';
import { CleanupEventListener } from './classroom/cleanup-events.js';
import { AccessControl, InMemoryAccessStore } from './access/entitlements.js';
import { PlanCatalog } from './access/plans.js';
import { PostgresAccessStore } from './access/postgres-store.js';
import { PostgresBillingStore } from './billing/postgres-store.js';
import { BillingProcessor } from './billing/processor.js';
import { BillingService } from './billing/service.js';
import { InMemoryBillingStore, type BillingStore } from './billing/store.js';
import { TestBillingProvider } from './billing/test-provider.js';

async function main(): Promise<void> {
  const config = loadConfig();

  /*
   * Observability is built first, before anything that could want to log.
   *
   * It also runs the redaction self-test, so a deployment whose secrets the
   * scanner cannot recognise stops here — before a single line is written.
   */
  const observability = buildApiObservability(config);
  const { logger, metrics } = observability;

  if (process.getuid?.() === 0) {
    logger.warn(
      'config.loaded',
      { reason: 'running_as_root' },
      'running as root — the provided container images run as the non-root `node` user; see README → Security',
    );
  }

  // Production cannot reach this: `resolveRuntimeOwner` refuses a missing owner
  // there. Anywhere else, say plainly that nobody chose this identity.
  if (config.sandbox.runtimeOwnerSource === 'development-default') {
    logger.warn(
      'config.loaded',
      { reason: 'runtime_owner_development_default' },
      `RUNTIME_OWNER_ID is unset; using the development owner '${config.sandbox.runtimeOwner}'. Set it explicitly, to the same value as sandboxd, for any shared runtime.`,
    );
  }

  // BETA-P0-011. The mode only — never the URL, which is operator input.
  const brokerTransport = config.sandbox.runtimeBrokerTransport;
  if (brokerTransport) {
    const plaintext = brokerTransport.mode !== 'tls';
    logger[plaintext ? 'warn' : 'info'](
      'config.loaded',
      { reason: `broker_transport_${brokerTransport.mode.replace(/-/g, '_')}` },
      plaintext
        ? `runtime broker transport: ${brokerTransport.mode} — capability secrets are not encrypted in transit; acceptable only on loopback or one host's private bridge`
        : `runtime broker transport: tls (${brokerTransport.ca ? 'private CA bundle' : 'system trust store'})`,
    );
  }

  // BETA-P0-012. The mode only — never the host or the connection string.
  const databaseTransport = config.progress.databaseTransport;
  if (databaseTransport && databaseTransport !== 'tls' && databaseTransport !== 'development-plaintext') {
    logger.warn(
      'config.loaded',
      { reason: `database_transport_${databaseTransport.replace(/-/g, '_')}` },
      `database transport: ${databaseTransport} — the database password is not encrypted in transit; acceptable only on a local socket, loopback or one host's private bridge`,
    );
  }

  const registry = new LabRegistry(config.labsDir);
  await registry.load();
  metrics.sessions.labsLoaded.set(registry.size);
  metrics.sessions.labLoadErrors.set(registry.loadErrors.length);
  if (registry.loadErrors.length > 0) {
    logger.warn(
      'config.loaded',
      { count: registry.loadErrors.length, reason: 'lab_definition_problems' },
      `lab definition problems: ${registry.loadErrors.join('; ')}`,
    );
  }
  if (registry.size === 0) {
    logger.error(
      'config.loaded',
      { reason: 'no_labs_loaded' },
      `no labs loaded from ${config.labsDir} — check LABS_DIR`,
    );
  }

  /*
   * Learning paths (V1 EPIC-02), read from labs/learning-paths beside the labs
   * they arrange and validated against the catalog just loaded. A refused path
   * is logged and reported on /health; it never stops the labs being served.
   */
  const learningPaths = await LearningPathCatalog.load(
    learningPathsDirectory(config.labsDir),
    labSourceFromRegistry(registry),
  );
  if (learningPaths.loadErrors.length > 0) {
    logger.warn(
      'config.loaded',
      { count: learningPaths.loadErrors.length, reason: 'learning_path_definition_problems' },
      `learning path problems: ${learningPaths.loadErrors.join('; ')}`,
    );
  }

  const { k8s, engines, workspace, kubernetes, providers, ansible } = buildSandboxComposition({ config });

  const terminal = config.terminalControlUrl
    ? new HttpTerminalControl({
        baseUrl: config.terminalControlUrl,
        secret: config.internalServiceSecret,
      })
    : noopTerminalControl;

  /*
   * Learning history (PLATFORM-005).
   *
   * Built before the session manager, because it is the layer above it: the
   * manager is given a listener that closes a student's *attempt* when their
   * sandbox goes away, and knows nothing else about persistence.
   *
   * A configured-but-unreachable database stops the API here rather than
   * silently falling back to memory — telling students their progress is saved
   * when it is not would be worse than not starting.
   */
  const learning = await buildProgressRuntime(
    config,
    logger.legacy('migration.applied'),
    ({ applied, latest, ledgerStartedAtSeconds }) => {
      metrics.database.migrationsApplied.set(applied);
      metrics.database.migrationVersion.set({ version: latest }, 1);
      // Disaster-recovery audit: when this database's history begins. Newer
      // than the last successful backup means it was re-created after that
      // backup (DatabaseRecreatedSinceLastBackup, RB-02).
      if (ledgerStartedAtSeconds !== null) metrics.database.ledgerStarted.set(ledgerStartedAtSeconds);
      logger.info('migration.applied', { count: applied, migrationVersion: latest });
    },
  );

  // BETA-P0-014. Production never reaches the memory fallbacks below.
  assertDurableStoresInProduction({ nodeEnv: config.nodeEnv, durable: learning.database !== null });

  /*
   * Session bookkeeping is durable when a database is configured.
   *
   * It used to be memory on the reasoning that sandboxes are disposable and the
   * reaper reconciles. That holds for one process; it does not survive a
   * restart or a second instance. A restart lost every session record while the
   * sandboxes kept running, so the student's lab became unreachable and the
   * sandbox became an orphan — and two instances could not see each other's
   * sessions at all.
   *
   * Memory remains the fallback when no database is configured outside
   * production, so local development and the hermetic test suite are unchanged. The warning says so
   * plainly rather than implying sessions are safe.
   */
  const sessionStore = learning.database
    ? new PostgresSessionStore(learning.database)
    : new InMemorySessionStore();
  metrics.database.storeInfo.set({ store: learning.store }, 1);
  if (learning.database) {
    logger.info('config.loaded', { store: 'postgres', durable: true }, 'durable session store');
  } else {
    logger.warn(
      'config.loaded',
      { store: 'memory', durable: false },
      'no DATABASE_URL configured — sessions are IN MEMORY and are lost on restart',
    );
  }

  /*
   * Identity, decided once at startup.
   *
   * `buildIdentityResolver` refuses to return a development resolver when
   * NODE_ENV=production, so a stale AUTH_MODE in a production environment file
   * stops the process instead of silently disabling authentication.
   */
  const users = learning.database
    ? new PostgresUserRepository(learning.database, config.auth.mode === 'oidc' ? 'oidc' : 'development')
    : new InMemoryUserRepository(config.auth.mode === 'oidc' ? 'oidc' : 'development');

  /*
   * Lab access, separate from sign-in — docs/commercial-access.md.
   *
   * Durable whenever the users are: an entitlement is a statement about a
   * `users` row, and the two live and are backed up together.
   */
  const accessStore = learning.database
    ? new PostgresAccessStore(learning.database)
    : new InMemoryAccessStore({ list: async () => (users instanceof InMemoryUserRepository ? users.list() : []) });
  /*
   * Plans name tracks; a plan naming a track the catalog does not have is a
   * typo that would sell something nobody can open, so it stops the start.
   */
  const accessPlans = config.accessPlans ?? new PlanCatalog();
  accessPlans.assertTracksExist(new Set(registry.tracks().map((t) => t.track)));
  const access = new AccessControl(accessStore, config.accessPolicy, () => new Date(), {
    plans: accessPlans,
    ...(config.lifetimes.maxActiveSessionsPerStudent !== undefined
      ? { deploymentSessionLimit: config.lifetimes.maxActiveSessionsPerStudent }
      : {}),
    trackOfLab: (labId) => (registry.has(labId) ? registry.get(labId).track : undefined),
    onUnknownPlan: (planId) =>
      logger.error(
        'access.plan_unknown',
        { planId, reason: 'plan_not_configured' },
        `an entitlement names plan ${planId}, which ACCESS_PLANS_FILE does not define: lab use is refused until it is`,
      ),
  });
  if (accessPlans.size > 0 || config.trial?.durationDays) {
    logger.info(
      'config.access_plans',
      { count: accessPlans.size },
      `access plans: ${accessPlans.list().map((p) => p.id).join(', ') || 'none'}; ` +
        `trials: ${config.trial?.durationDays ? `${config.trial.durationDays} days` : 'off'}`,
    );
  }
  /*
   * Billing — docs/billing.md. Off unless BILLING_PROVIDER is set; `test` is
   * the only provider and is refused under production by the config loader.
   * Its state lives beside the entitlements it changes, in one transaction.
   */
  let billing:
    | { processor: BillingProcessor; provider: TestBillingProvider; store: BillingStore; service: BillingService }
    | undefined;
  if (config.billing) {
    const provider = new TestBillingProvider({
      webhookSecret: config.billing.webhookSecret,
      appUrl: config.publicOrigin ?? config.allowedOrigins[0] ?? 'http://localhost:3000',
    });
    const store: BillingStore =
      accessStore instanceof PostgresAccessStore && learning.database
        ? new PostgresBillingStore(learning.database, accessStore)
        : new InMemoryBillingStore(accessStore);
    const processor = new BillingProcessor({
      provider,
      store,
      offers: config.billing.offers,
      plans: accessPlans,
      policy: config.billing.policy,
      logger,
      ...(metrics.billing ? { metrics: metrics.billing } : {}),
    });
    billing = {
      provider,
      store,
      processor,
      service: new BillingService({
        provider,
        store,
        processor,
        access: accessStore,
        offers: config.billing.offers,
        plans: accessPlans,
        policy: config.billing.policy,
        appUrl: config.publicOrigin ?? config.allowedOrigins[0] ?? 'http://localhost:3000',
        logger,
        ...(metrics.billing ? { metrics: metrics.billing } : {}),
      }),
    };
    logger.warn(
      'config.billing',
      { provider: provider.id, count: config.billing.offers.length },
      `billing is ON in TEST mode (provider ${provider.id}, ${config.billing.offers.length} offer(s)): ` +
        'simulated payments only, never real money; refused under NODE_ENV=production',
    );
  }

  logger.info(
    'config.loaded',
    { accessPolicy: config.accessPolicy },
    config.accessPolicy === 'entitlement'
      ? 'lab access requires an ACTIVE entitlement (ACCESS_POLICY=entitlement)'
      : 'lab access is OPEN to every signed-in account (ACCESS_POLICY=open)',
  );

  /*
   * Private-beta admission — applied before authentication ever grants
   * access, on both the bearer and browser paths (buildIdentityResolver below,
   * and the browser sign-in wiring further down). `open` unless explicitly
   * restricted; production defaults to `allowlist` and fails closed on an
   * empty or invalid allowlist — see `loadAdmissionConfig`.
   */
  const admission = new AdmissionPolicy(config.admission);
  logger.info(
    'config.loaded',
    {},
    config.admission.mode === 'allowlist'
      ? `private-beta admission is ON: ${config.admission.approvedEmails.size} approved address(es)`
      : 'private-beta admission is OFF (ADMISSION_MODE=open) — every identity the OIDC provider verifies is admitted',
  );

  const onJwksFetch = jwksFetchMetricHook(metrics.auth);
  const identityResolver = buildIdentityResolver({
    config: { mode: config.auth.mode, nodeEnv: config.auth.nodeEnv },
    users,
    admission,
    ...(config.auth.oidc
      ? { verifier: new OidcTokenVerifier({ ...config.auth.oidc, onJwksFetch }) }
      : {}),
  });
  if (identityResolver.mode === 'oidc') {
    logger.info('config.loaded', { authMode: 'oidc' }, `OIDC identity (issuer ${config.auth.oidc?.issuer})`);
  } else {
    metrics.common.securityEvents.inc({ service: 'api', event: 'dev_identity_in_use' });
    logger.warn(
      'config.loaded',
      { authMode: 'development', securityEvent: 'dev_identity_in_use' },
      'DEVELOPMENT identity — every caller is whoever they claim to be. Never for production.',
    );
  }

  /*
   * The browser half — PLATFORM-010.
   *
   * Durable when a database is configured, so a signed-in browser survives an
   * API restart and any instance can resolve a session it did not create —
   * exactly the argument that made lab sessions durable in PLATFORM-008. In
   * memory otherwise, and it says so, rather than quietly signing everyone out
   * on every deploy without explanation.
   */
  const authSessions: AuthSessionStore = learning.database
    ? new PostgresAuthSessionStore(learning.database)
    : new InMemoryAuthSessionStore();
  logger[learning.database ? 'info' : 'warn'](
    'config.loaded',
    { store: learning.database ? 'postgres' : 'memory' },
    learning.database
      ? 'durable browser sessions'
      : 'no DATABASE_URL configured — browser sign-ins are IN MEMORY and are lost on restart',
  );

  /*
   * The confidential OIDC client and its ID-token verifier, when configured.
   *
   * Null without `OIDC_CLIENT_SECRET` (outside production — production refuses
   * to start without it), and `/auth/config` then tells the frontend that
   * signing in is not available here. Built by the same function the test
   * suite uses, so the verifier options proven there are the ones that run.
   */
  const { client: browserClient, idTokenVerifier } = buildBrowserSignIn(config.auth, { onJwksFetch });

  if (browserClient) {
    logger.info(
      'config.loaded',
      { authMode: config.auth.mode },
      `browser sign-in enabled — redirect ${config.auth.browserFlow!.redirectUri}`,
    );
  } else if (config.auth.mode === 'oidc') {
    logger.info(
      'config.loaded',
      { authMode: 'oidc' },
      'browser sign-in NOT configured (no OIDC_CLIENT_SECRET) — the API accepts bearer tokens only',
    );
  }

  /*
   * Expired browser sessions are swept on the same timer budget as sandboxes.
   *
   * `resolve` already refuses an expired row, so this is housekeeping rather
   * than a security control — but a table that only grows is an operational
   * problem, and the sweep is one indexed DELETE.
   */
  const authSessionSweeper = setInterval(() => {
    void authSessions
      .purgeExpired()
      .then((purged) => {
        if (typeof purged === 'number' && purged > 0) {
          metrics.database.authSessionsPurged.inc(purged);
          logger.info('auth.sessions.purged', { count: purged });
        }
      })
      .catch((error: unknown) => {
        logger.error('auth.sessions.purged', { outcome: 'failed', err: error });
      });
  }, config.reaperIntervalSeconds * 1000);
  authSessionSweeper.unref();

  /*
   * What happened to each lab, for the classroom view (migration 008). Durable
   * with the sessions it describes; purged after SESSION_EVENT_RETENTION_DAYS
   * on the same timer, so the table cannot only grow.
   */
  const sessionEvents: SessionEventStore = learning.database
    ? new PostgresSessionEventStore(learning.database)
    : new InMemorySessionEventStore();
  const sessionEventSweeper = setInterval(() => {
    const before = new Date(Date.now() - SESSION_EVENT_RETENTION_DAYS * 86_400_000).toISOString();
    void sessionEvents
      .purgeOlderThan(before)
      .then((purged) => {
        if (purged > 0) logger.info('session_events.purged', { count: purged });
      })
      .catch((error: unknown) => {
        logger.error('session_events.purged', { outcome: 'failed', err: error });
      });
  }, config.reaperIntervalSeconds * 1000);
  sessionEventSweeper.unref();

  const sessions = new SessionManager({
    registry,
    providers,
    store: sessionStore,
    policy: config.policy,
    lifetimes: config.lifetimes,
    namespaceSecret: config.namespaceSecret,
    terminal,
    // The attempt is closed first; then the cleanup is recorded for the
    // classroom view, even if closing the attempt failed.
    listener: new CleanupEventListener(
      sessionEvents,
      async (sessionId) => (await sessionStore.get(sessionId))?.ownerUserId,
      logger,
      new AttemptClosingListener(learning.progress, logger.legacy('progress.write_failed', 'warn')),
    ),
    logger: logger.legacy('session.transition'),
    metrics: sessionMetricsHooks(metrics.sessions),
  });

  // When the reaper last finished a sweep, for the operator socket's status.
  let reaperLastSuccessMs: number | undefined;

  // Students are never responsible for cleanup. The reaper reclaims expired,
  // idle, and orphaned sandboxes across *every* substrate; see
  // services/lab-orchestrator/src/session/reaper.ts.
  const reaper = new SessionReaper({
    sessions,
    providers,
    intervalMs: config.reaperIntervalSeconds * 1000,
    retentionMs: config.sessionRetentionMinutes * 60_000,
    log: logger.legacy('reaper.sweep.completed'),
    logProblem: logger.legacy('reaper.sweep.failed', 'warn'),
    metrics: {
      onSweep: (event) => {
        /*
         * `started` seeds the last-success timestamp without counting as a
         * sweep — see `SessionReaper.start()`. Counting it would inflate the
         * sweep rate by one per deploy.
         */
        if (event.outcome === 'started') {
          metrics.reaper.lastSuccess.set(Date.now() / 1000);
          reaperLastSuccessMs = Date.now();
          return;
        }
        metrics.reaper.sweeps.inc({ outcome: event.outcome });
        metrics.reaper.sweepDuration.observe(event.durationMs / 1000);
        // BETA-P0-018: a completed sweep can still be failing on some sessions.
        metrics.reaper.lastSweepErrors.set(event.errors ?? 0);
        if (event.outcome === 'ok') {
          // A timestamp, not a counter: a counter that stops rising looks
          // exactly like a quiet period, and "cleanup stopped" has to be
          // detectable without anyone noticing an absence.
          metrics.reaper.lastSuccess.set(Date.now() / 1000);
          reaperLastSuccessMs = Date.now();
          for (const [provider, count] of Object.entries(event.orphansByProvider)) {
            metrics.reaper.orphansFound.set({ provider }, count);
          }
        }
      },
      onReclaimed: (reason, provider) => {
        metrics.reaper.reclaimed.inc({ reason, provider });
      },
      onSkipped: (reason) => {
        metrics.reaper.skipped.inc({ reason });
      },
      onDeleteFailed: (provider, reason) => {
        metrics.reaper.deleteFailures.inc({ provider, reason });
      },
      onRecovered: (reason) => {
        metrics.reaper.recoveries.inc({ reason });
      },
      onTeardownIncomplete: (reason) => {
        metrics.reaper.teardownsIncomplete.inc({ reason });
      },
    },
  });
  reaper.start();

  // The reaper's counterpart on the persistent side: it closes attempts whose
  // sandbox is gone in a way nothing could report — an API restart, most of
  // all. It only ever touches attempts older than the absolute session
  // lifetime whose session no longer occupies a slot.
  const attemptSweeper = new AbandonedAttemptSweeper({
    progress: learning.progress,
    maxSessionSeconds: config.lifetimes.maxSessionSeconds,
    liveSessionIds: async () => (await sessions.listOccupying()).map((session) => session.sessionId),
    intervalMs: config.reaperIntervalSeconds * 1000,
    log: logger.legacy('progress.write_failed', 'warn'),
  });
  attemptSweeper.start();

  const course = learning.database && configuredCourse(config, process.env);
  const preview = course?.mode === 'preview' || process.env.API_LOOPBACK_ONLY === '1';
  const certification = course && learning.database ? {
    course,
    db: learning.database,
    subjects: (process.env.CERT_SUBJECTS ?? '').split(',').filter(Boolean),
    issuer: config.auth.oidc!.issuer,
  } : undefined;
  const app = createApp({
    assignmentDb: learning.database ?? undefined,
    certification,
    registry,
    sessions,
    k8s,
    engines,
    ansible,
    workspace,
    config,
    learningPaths,
    identityResolver,
    admission,
    browserAuth: { users, authSessions, client: browserClient, idTokenVerifier },
    access,
    sessionEvents,
    ...(billing ? { billing } : {}),
    reaperLastSuccessMs: () => reaperLastSuccessMs,
    observability: {
      logger,
      metrics: {
        common: metrics.common,
        sessions: metrics.sessions,
        verification: metrics.verification,
        auth: metrics.auth,
      },
    },
    /*
     * One line per authorization decision, and one counter increment.
     *
     * `authorizationResult` on the metric is exactly the value on the audit
     * line, so the two can never disagree about what happened — which matters
     * because a rising `denied-not-owner` rate is the signal that distinguishes
     * somebody probing session ids from an ordinary bug.
     */
    authAudit: (event) => {
      metrics.auth.authzDecisions.inc(authzDecisionLabels(event));
      logger.info('authz.decision', {
        requestId: event.requestId,
        ...(event.authenticatedUserId ? { userId: event.authenticatedUserId } : {}),
        ...(event.sessionId ? { sessionId: event.sessionId } : {}),
        action: event.action,
        authorizationResult: event.authorizationResult,
        ...(event.accessState ? { accessState: event.accessState } : {}),
      });
      if (event.authorizationResult === 'denied-not-owner') {
        metrics.common.securityEvents.inc({
          service: 'api',
          event: 'unowned_session_access',
        });
      }
    },
    progress: {
      progress: learning.progress,
      identity: learning.identity,
      store: learning.store,
      durable: learning.durable,
    },
  });

  /*
   * Scrape-time collectors, and the database probe that backs `/readyz`.
   *
   * Registered before the listener starts so the first scrape is already
   * truthful rather than reporting zeroes for a cycle.
   */
  installRuntimeCollectors({
    metrics,
    sessions,
    registry,
    progress: learning.progress,
    database: learning.database,
    authSessions,
    config,
    logger,
    recordDatabaseProbe: observability.recordDatabaseProbe,
  });

  /*
   * BETA-P0-018 — the TLS edge, backup freshness, host pressure and the
   * NetworkPolicy attestation, each on its own timer and never inside a scrape.
   * The attestation is read with the same cluster client and the same network
   * contract the Kubernetes provider gates admission on.
   */
  installOperationsCollectors({
    metrics: metrics.operations,
    config: config.operations,
    logger,
    ...(config.policy.network.attestation.required
      ? { attestation: { k8s, network: config.policy.network } }
      : {}),
  });

  const observabilityServer = observability.start({
    databaseConfigured: learning.database !== null,
    labsLoaded: () => registry.size,
  });

  metrics.common.configInfo.set(
    {
      service: 'api',
      auth_mode: config.auth.mode,
      lab_provider: config.provider,
      store: learning.store,
    },
    1,
  );
  metrics.sessions.capacityLimit.set(config.lifetimes.maxActiveSessions);
  // Absent, not zero, when no per-student limit is configured.
  if (config.lifetimes.maxActiveSessionsPerStudent !== undefined) {
    metrics.sessions.perStudentLimit.set(config.lifetimes.maxActiveSessionsPerStudent);
  }

  /*
   * The operator socket: what an instructor on the host can ask this process
   * about its sessions, and the one way to end a single student's lab by hand
   * (docs/runbooks/private-beta-operations.md §7). Off unless configured; the
   * compose files place it in the container's private /tmp.
   */
  const operatorSocket = config.operations.operatorSocketPath
    ? await startOperatorSocket({
        socketPath: config.operations.operatorSocketPath,
        logger,
        handler: createOperatorHandler({
          sessions,
          logger,
          actions: metrics.operations.operatorActions,
          launchesPaused: config.launchesPaused === true,
          retentionSeconds: config.sessionRetentionMinutes * 60,
          reaperLastSuccessMs: () => reaperLastSuccessMs,
          reaperIntervalSeconds: config.reaperIntervalSeconds,
          access: {
            store: accessStore,
            policy: config.accessPolicy,
            plans: accessPlans,
            trial: config.trial ?? { durationDays: null, planId: null },
          },
          users,
          authSessions,
        }),
      })
    : null;

  const server = app.listen(config.port, preview ? '127.0.0.1' : '0.0.0.0', () => {
    observability.markStarted();

    logger.info(
      'process.started',
      {
        port: config.port,
        labsLoaded: registry.size,
        store: learning.store,
        durable: learning.durable,
        authMode: config.auth.mode,
        version: config.observability.version,
        commit: config.observability.commit,
      },
      `api listening on :${config.port} — ${registry.size} labs, kubernetes substrate=${kubernetes.name} ` +
        `cluster=${config.clusterName} endpoint=${k8s.clusterEndpoint().server}`,
    );

    logger.info(
      'config.loaded',
      { reason: 'session_lifetimes' },
      `sessions: max=${config.lifetimes.maxActiveSessions} ` +
        `per_student=${config.lifetimes.maxActiveSessionsPerStudent ?? 'unlimited'} lifetime=${config.lifetimes.maxSessionSeconds / 60}m ` +
        `idle=${config.lifetimes.idleTimeoutSeconds / 60}m warn=${config.lifetimes.warningSeconds / 60}m` +
        (config.launchesPaused ? ' launches=PAUSED (LAB_LAUNCHES_PAUSED)' : ''),
    );

    logger.info(
      'config.loaded',
      { reason: 'docker_track' },
      config.dockerEnabled
        ? `docker sandboxes: image=${config.policy.docker.image} network=${config.policy.docker.network} ` +
            `memory=${config.policy.docker.memory} cpus=${config.policy.docker.cpus} pids=${config.policy.docker.pidsLimit}`
        : 'docker track disabled (DOCKER_TRACK_ENABLED=false)',
    );

    void sessions.providers.statuses().then((statuses) => {
      for (const status of statuses) {
        logger[status.available ? 'info' : 'warn'](
          'provider.registered',
          {
            provider: status.providerId,
            implementation: status.implementation,
            sandboxKind: status.sandboxKind,
            outcome: status.available ? 'available' : 'unavailable',
            ...(status.reason ? { reason: status.reason } : {}),
          },
          `provider ${status.providerId}: ${status.available ? 'available' : `unavailable — ${status.reason ?? 'unknown'}`}`,
        );
      }
    });
  });

  if (certification) {
    const sweep = setInterval(() => {
      void expireDue(certification.db, certification.course).catch(() =>
        logger.warn('progress.write_failed', {}, 'Could not finalize overdue practice exams'));
    }, 15000);
    sweep.unref();
    server.once('close', () => clearInterval(sweep));
  }

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      logger.info('process.stopping', {}, `${signal} received`);
      reaper.stop();
      attemptSweeper.stop();
      clearInterval(authSessionSweeper);
      clearInterval(sessionEventSweeper);
      observabilityServer.close();
      operatorSocket?.close();
      /*
       * Starts and resets still running are cut off below. Hand them to the
       * reaper first (SessionManager.interruptInFlight), while the pool is
       * open: otherwise each holds its student's slot behind "Preparing…" for
       * the ten-minute abandoned-operation grace. Bounded, so a database that
       * does not answer cannot eat the shutdown budget.
       */
      const handOver = Promise.race([
        sessions.interruptInFlight().then(({ starts, resets }) => {
          if (starts + resets > 0) {
            logger.warn(
              'process.stopping',
              { reason: 'operations_interrupted', count: starts + resets },
              `handed ${starts} start(s) and ${resets} reset(s) still running to the reaper`,
            );
          }
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 3_000).unref()),
      ]);
      server.close(() => {
        // Release the connection pool so a restart does not leave connections
        // hanging on the database side — after the hand-over has used it.
        void handOver.finally(() => {
          const closed = learning.database?.close() ?? Promise.resolve();
          void closed.catch(() => undefined).finally(() => process.exit(0));
        });
      });
      // `close` waits for in-flight requests, and Start Lab holds its request
      // for the whole provisioning (up to the 180 s ready timeout). Docker's
      // grace is 10 s: past it the api was SIGKILLed with the pool still open.
      // Cut the remaining connections at 7 s, so the callback above still
      // releases the pool; a start cut off here is recovered by the reaper
      // (abandoned start), as after any api restart.
      setTimeout(() => {
        logger.warn('process.stopping', { reason: 'shutdown_deadline' }, 'requests still in flight after 7 s; closing their connections');
        server.closeAllConnections();
      }, 7_000).unref();
      setTimeout(() => process.exit(0), 9_000).unref();
    });
  }
}

main().catch((error: unknown) => {
  /*
   * Deliberately `console.error` and not the structured logger.
   *
   * This is the one path where the logger may not exist yet — the redaction
   * self-test and the label policy both run inside `buildApiObservability`, and
   * a failure there has to be reportable. Those messages name a variable or a
   * metric, never a value.
   */
  // eslint-disable-next-line no-console
  console.error('[api] failed to start:', error instanceof Error ? error.message : error);
  process.exit(1);
});
