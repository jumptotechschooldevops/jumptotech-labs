/**
 * Private-beta admission reaches the terminal boundary.
 *
 * `terminal-sign-in-binding.test.ts` proved that `/internal/sessions/:id/{credentials,activity}`
 * re-checks the browser sign-in (`asid`) and the lab entitlement. Neither
 * check is admission: a confirmed review found that removing a student from
 * `ADMISSION_APPROVED_EMAILS` never reached this boundary at all — new
 * credential issuance, reconnects, and an already-open terminal's activity
 * reports all kept working regardless, and a bearer-started session (which
 * carries no `asid`) had no re-check whatsoever.
 *
 * This file proves the fix in `routes/internal.ts`'s `requireOwnedSession`:
 * admission is now re-checked there unconditionally — cookie-started and
 * bearer-started sessions alike — on every credential fetch, every
 * reconnect, and every activity report.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { Express } from 'express';
import {
  DEFAULT_SESSION_POLICY,
  InMemorySessionStore,
  KindLabProvider,
  LabRegistry,
  LinuxLabProvider,
  ProviderRegistry,
  SessionManager,
  verifySessionToken,
} from '@jumptotech/lab-orchestrator';
import { FakeKubernetes, fakeExec } from '@jumptotech/lab-orchestrator/testing';
import { FakeContainerRuntime } from '@jumptotech/lab-orchestrator/testing/containers';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { buildIdentityResolver } from '../src/auth/resolvers.js';
import { OidcTokenVerifier } from '../src/auth/oidc.js';
import { OidcBrowserClient } from '../src/auth/oidc-client.js';
import { InMemoryUserRepository } from '../src/auth/users.js';
import { InMemoryAuthSessionStore } from '../src/auth/browser-session.js';
import { AdmissionPolicy } from '../src/auth/admission.js';
import { startFakeIdentityProvider, type FakeIdentityProvider } from './oidc-identity.js';
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SECRET = 'terminal-admission-terminal-session-secret';
const APP_URL = 'http://localhost:3000';
const API_AUDIENCE = 'jumptotech-labs-api';

let idp: FakeIdentityProvider;
let registry: LabRegistry;

beforeAll(async () => {
  idp = await startFakeIdentityProvider();
  registry = await realCatalog();
});

afterAll(async () => {
  await idp.close();
});

interface Harness {
  app: Express;
  users: InMemoryUserRepository;
  sessions: SessionManager;
  /** The live backing set — mutate it to simulate an allowlist edit taking effect, with no restart. */
  approvedEmails: Set<string>;
}

function buildApp(approvedEmails: Set<string>): Harness {
  const config = loadConfig({
    TERMINAL_SESSION_SECRET: SECRET,
    LABS_DIR: path.join(repoRoot, 'labs'),
    ALLOWED_ORIGINS: APP_URL,
    PUBLIC_ORIGIN: APP_URL,
    AUTH_MODE: 'oidc',
    OIDC_ISSUER: idp.issuer,
    OIDC_CLIENT_ID: idp.clientId,
    OIDC_CLIENT_SECRET: idp.clientSecret,
    OIDC_AUDIENCE: API_AUDIENCE,
  } as NodeJS.ProcessEnv);

  const admission = new AdmissionPolicy({ mode: 'allowlist', approvedEmails });
  const users = new InMemoryUserRepository('oidc');
  const authSessions = new InMemoryAuthSessionStore();
  const k8s = new FakeKubernetes();

  const providers = new ProviderRegistry({ availabilityTtlMs: 0 });
  providers.register({
    provider: new KindLabProvider({ k8s, clusterName: 'jumptotech-labs', exec: fakeExec() }),
  });
  providers.register({ provider: new LinuxLabProvider({ runtime: new FakeContainerRuntime() }) });

  const sessions = new SessionManager({
    registry,
    providers,
    store: new InMemorySessionStore(),
    policy: DEFAULT_SESSION_POLICY,
    lifetimes: config.lifetimes,
    namespaceSecret: SECRET,
  });

  const app = createApp({
    registry,
    sessions,
    k8s,
    config,
    identityResolver: buildIdentityResolver({
      config: { mode: 'oidc', nodeEnv: 'test' },
      users,
      verifier: new OidcTokenVerifier({ issuer: idp.issuer, audience: API_AUDIENCE }),
      admission,
    }),
    admission,
    browserAuth: {
      users,
      authSessions,
      client: new OidcBrowserClient({
        issuer: idp.issuer,
        clientId: idp.clientId,
        clientSecret: idp.clientSecret,
        redirectUri: config.auth.browserFlow!.redirectUri,
        scopes: config.auth.browserFlow!.scopes,
      }),
      idTokenVerifier: new OidcTokenVerifier({ issuer: idp.issuer, audience: idp.clientId }),
    },
  });

  return { app, users, sessions, approvedEmails };
}

function cookieValue(setCookie: string[] | undefined, name: string): string | undefined {
  for (const header of setCookie ?? []) {
    const match = new RegExp(`^${name}=([^;]*)`).exec(header);
    if (match && match[1]) return match[1];
  }
  return undefined;
}

async function signIn(app: Express, subject: string, email: string): Promise<string> {
  idp.signInAs({ subject, email, emailVerified: true });
  const login = await request(app).get('/auth/login');
  const tx = (login.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]).join('; ');
  const authorize = await fetch(login.headers.location as string, { redirect: 'manual' });
  const back = new URL(authorize.headers.get('location')!);
  const callback = await request(app)
    .get('/auth/callback')
    .query({ code: back.searchParams.get('code')!, state: back.searchParams.get('state')! })
    .set('Cookie', tx);
  return `jtt_session=${cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session')!}`;
}

async function start(app: Express, cookie: string) {
  const res = await request(app).post('/api/labs/LINUX-001/start').set('Cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data as { session: { sessionId: string }; terminal: { token: string } };
}

function internal(app: Express, route: 'credentials' | 'activity', sid: string, body: Record<string, unknown>) {
  return request(app).post(`/internal/sessions/${sid}/${route}`).set('x-internal-secret', SECRET).send(body);
}

/** What the terminal service forwards: the verified token's claims, nothing else. */
function forwarded(token: string): Record<string, unknown> {
  const claims = verifySessionToken(token, SECRET);
  return { ownerUserId: claims.uid, ...(claims.asid !== undefined ? { authSession: claims.asid } : {}) };
}

beforeEach(() => {
  idp.nextIdToken({});
});

describe('new terminal credentials (requirement 2 — issuance)', () => {
  it('refuses a credential fetch once the owner is removed from the allowlist — same lab session, no restart', async () => {
    const { app, approvedEmails } = buildApp(new Set(['alice@example.com']));
    const alice = await signIn(app, 'auth0|alice', 'alice@example.com');
    const started = await start(app, alice);
    const sid = started.session.sessionId;
    const claims = forwarded(started.terminal.token);

    expect((await internal(app, 'credentials', sid, claims)).status).toBe(200);

    // The allowlist is edited — the policy becomes active with no restart and
    // no change to the session row, the cookie, or the auth-session record.
    approvedEmails.delete('alice@example.com');

    const refused = await internal(app, 'credentials', sid, claims);
    expect(refused.status).toBe(401);
    expect(refused.body.error.code).toBe('AUTH_NOT_ADMITTED');
    expect(JSON.stringify(refused.body)).not.toMatch(/alice@example\.com|kubeconfig|containerRef/);
  });

  it('never exposes the owner’s email or the allowlist contents in a revoked-owner refusal', async () => {
    const { app, approvedEmails } = buildApp(new Set(['alice@example.com']));
    const alice = await signIn(app, 'auth0|alice', 'alice@example.com');
    const started = await start(app, alice);
    const sid = started.session.sessionId;
    const claims = forwarded(started.terminal.token);

    approvedEmails.delete('alice@example.com');
    approvedEmails.add('mallory@example.com'); // an unrelated address that must also never leak

    const refused = await internal(app, 'credentials', sid, claims);
    expect(refused.status).toBe(401);
    const text = JSON.stringify(refused.body);
    for (const address of ['alice@example.com', 'mallory@example.com']) {
      expect(text).not.toContain(address);
    }
    expect(text).not.toMatch(/kubeconfig|containerRef/);
  });
});

describe('reconnects (requirement 3 — establishing or reconnecting)', () => {
  it('refuses a reconnect’s credential re-fetch after revocation, exactly like the first fetch', async () => {
    const { app, approvedEmails } = buildApp(new Set(['alice@example.com']));
    const alice = await signIn(app, 'auth0|alice', 'alice@example.com');
    const started = await start(app, alice);
    const sid = started.session.sessionId;
    const claims = forwarded(started.terminal.token);

    // First connection succeeds.
    expect((await internal(app, 'credentials', sid, claims)).status).toBe(200);
    approvedEmails.delete('alice@example.com');

    // The terminal service's `fetchTerminalContext` call on attach *and* on
    // reattach both resolve to this same endpoint (server.ts); simulating a
    // second call is simulating the reconnect.
    const reconnect = await internal(app, 'credentials', sid, claims);
    expect(reconnect.status).toBe(401);
    expect(reconnect.body.error.code).toBe('AUTH_NOT_ADMITTED');
  });
});

describe('an existing connection’s activity report (requirement 4 — recheck while open)', () => {
  it('refuses the activity report once revoked, which is what closes an already-open terminal', async () => {
    const { app, sessions, approvedEmails } = buildApp(new Set(['alice@example.com']));
    const alice = await signIn(app, 'auth0|alice', 'alice@example.com');
    const started = await start(app, alice);
    const sid = started.session.sessionId;
    const claims = forwarded(started.terminal.token);

    expect((await internal(app, 'activity', sid, claims)).status).toBe(200);

    approvedEmails.delete('alice@example.com');

    const refused = await internal(app, 'activity', sid, claims);
    expect(refused.status).toBe(401);
    expect(refused.body.error.code).toBe('AUTH_NOT_ADMITTED');
    // The lab itself is untouched — admission ends the terminal, not the lab.
    expect((await sessions.get(sid))?.status).toBe('ACTIVE');
    // That the terminal's activity watchdog actually treats this code as
    // authority-ending (so it closes the socket, not just logs a warning) is
    // proven in services/terminal/test/admission-authority-refusal.test.ts —
    // a cross-package relative import from here would violate this
    // package's `rootDir`.
  });
});

describe('bearer-started sessions — requirement 5 (no asid claim at all)', () => {
  it('refuses credentials and activity for a bearer-started session once the owner is revoked', async () => {
    const { app, approvedEmails } = buildApp(new Set(['svc-bearer@example.com']));
    const now = Math.floor(Date.now() / 1000);
    const bearer = await idp.sign({
      iss: idp.issuer,
      aud: API_AUDIENCE,
      sub: 'svc|bearer',
      email: 'svc-bearer@example.com',
      email_verified: true,
      iat: now,
      exp: now + 600,
    });
    const started = await request(app).post('/api/labs/LINUX-001/start').set('Authorization', `Bearer ${bearer}`);
    expect(started.status, started.text).toBe(200);
    const sid = started.body.data.session.sessionId as string;
    const claims = forwarded(started.body.data.terminal.token);

    // No `asid` at all: the pre-fix code path had nothing to re-check here.
    expect(claims.authSession).toBeUndefined();
    expect((await internal(app, 'credentials', sid, claims)).status).toBe(200);

    approvedEmails.delete('svc-bearer@example.com');

    const refusedCreds = await internal(app, 'credentials', sid, claims);
    expect(refusedCreds.status).toBe(401);
    expect(refusedCreds.body.error.code).toBe('AUTH_NOT_ADMITTED');

    const refusedActivity = await internal(app, 'activity', sid, claims);
    expect(refusedActivity.status).toBe(401);
    expect(refusedActivity.body.error.code).toBe('AUTH_NOT_ADMITTED');
  });
});

describe('preserved checks — requirement 8', () => {
  it('still refuses a mismatched owner before admission is even consulted', async () => {
    const { app } = buildApp(new Set(['alice@example.com', 'bob@example.com']));
    const alice = await signIn(app, 'auth0|alice', 'alice@example.com');
    const bob = await signIn(app, 'auth0|bob', 'bob@example.com');
    const a = await start(app, alice);
    const b = await start(app, bob);

    const claimsA = forwarded(a.terminal.token);
    const crossed = await internal(app, 'credentials', b.session.sessionId, claimsA);
    expect(crossed.status).toBe(403);
    expect(crossed.body.error.code).toBe('SESSION_NOT_OWNED');
  });

  it('still admits an approved owner — the fix adds a gate, not a universal refusal', async () => {
    const { app } = buildApp(new Set(['alice@example.com']));
    const alice = await signIn(app, 'auth0|alice', 'alice@example.com');
    const started = await start(app, alice);
    const claims = forwarded(started.terminal.token);
    expect((await internal(app, 'credentials', started.session.sessionId, claims)).status).toBe(200);
    expect((await internal(app, 'activity', started.session.sessionId, claims)).status).toBe(200);
  });
});

describe('fail-closed when admission cannot be verified — requirement 6', () => {
  it('refuses rather than admits when the owner account cannot be found, in allowlist mode', async () => {
    // Exercises `requireOwnedSession` directly, with `users` omitted — the
    // "composition root forgot to wire it" case `internal.ts`'s fail-closed
    // branch guards against.
    const { createInternalRoutes } = await import('../src/routes/internal.js');
    const { InMemorySessionStore: Store, SessionManager: Manager, DEFAULT_SESSION_POLICY: policy } = await import(
      '@jumptotech/lab-orchestrator'
    );
    const admission = new AdmissionPolicy({ mode: 'allowlist', approvedEmails: new Set(['alice@example.com']) });
    const config = loadConfig({
      TERMINAL_SESSION_SECRET: SECRET,
      LABS_DIR: path.join(repoRoot, 'labs'),
      ALLOWED_ORIGINS: APP_URL,
    } as NodeJS.ProcessEnv);
    const k8s = new FakeKubernetes();
    const providers = new ProviderRegistry({ availabilityTtlMs: 0 });
    providers.register({ provider: new KindLabProvider({ k8s, clusterName: 'jumptotech-labs', exec: fakeExec() }) });
    providers.register({ provider: new LinuxLabProvider({ runtime: new FakeContainerRuntime() }) });
    const sessions = new Manager({
      registry,
      providers,
      store: new Store(),
      policy,
      lifetimes: config.lifetimes,
      namespaceSecret: SECRET,
    });
    const { session } = await sessions.start('LINUX-001', 'usr-alice');

    const express = (await import('express')).default;
    const app = express();
    app.use(express.json());
    // `users` deliberately omitted — `admission` is in allowlist mode with no
    // way to look the owner up.
    app.use('/internal', createInternalRoutes({ sessions, config, admission }));

    const res = await request(app)
      .post(`/internal/sessions/${session.sessionId}/credentials`)
      .set('x-internal-secret', SECRET)
      .send({ ownerUserId: 'usr-alice' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_NOT_ADMITTED');
  });
});
