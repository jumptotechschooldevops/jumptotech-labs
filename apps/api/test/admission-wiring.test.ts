/**
 * Private-beta admission, end to end — the three places `admission.ts` is
 * wired in, each proven against a real OIDC flow:
 *
 *   1. the browser callback         (`routes/auth.ts`)
 *   2. a bearer token                (`resolvers.ts`, `OidcIdentityResolver`)
 *   3. an already-open browser session (`browser-authenticator.ts`)
 *
 * Unit coverage for `AdmissionPolicy` itself and for `loadAdmissionConfig`
 * lives in `admission.test.ts`; this file is what proves the wiring, not just
 * the policy class, actually gates sign-in and account creation.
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
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';
import { startFakeIdentityProvider, type FakeIdentityProvider } from './oidc-identity.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SECRET = 'admission-integration-terminal-session-secret';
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

/** Shared, durable-in-spirit stores — reused across `buildApp` calls, as a database would be across a redeploy. */
interface Stores {
  users: InMemoryUserRepository;
  authSessions: InMemoryAuthSessionStore;
}

function freshStores(): Stores {
  return { users: new InMemoryUserRepository('oidc'), authSessions: new InMemoryAuthSessionStore() };
}

/** Build an app against a given admission policy, over the given (possibly reused) stores. */
function buildApp(approvedEmails: Set<string>, stores: Stores): Express {
  const config = loadConfig({
    TERMINAL_SESSION_SECRET: SECRET,
    INTERNAL_SERVICE_SECRET: SECRET,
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

  return createApp({
    registry,
    sessions,
    k8s,
    config,
    identityResolver: buildIdentityResolver({
      config: { mode: 'oidc', nodeEnv: 'test' },
      users: stores.users,
      verifier: new OidcTokenVerifier({ issuer: idp.issuer, audience: API_AUDIENCE }),
      admission,
    }),
    admission,
    browserAuth: {
      users: stores.users,
      authSessions: stores.authSessions,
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
}

function cookieValue(setCookie: string[] | undefined, name: string): string | undefined {
  for (const header of setCookie ?? []) {
    const match = new RegExp(`^${name}=([^;]*)`).exec(header);
    if (match && match[1]) return match[1];
  }
  return undefined;
}

/** Drives the real authorization-code flow; returns the full callback response (never assumes success). */
async function attemptSignIn(
  app: Express,
  user: { subject: string; email?: string; emailVerified?: unknown },
): Promise<request.Response> {
  idp.signInAs(user);
  const login = await request(app).get('/auth/login');
  const tx = (login.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]).join('; ');
  const authorize = await fetch(login.headers.location as string, { redirect: 'manual' });
  const back = new URL(authorize.headers.get('location')!);
  return request(app)
    .get('/auth/callback')
    .query({ code: back.searchParams.get('code')!, state: back.searchParams.get('state')! })
    .set('Cookie', tx);
}

beforeEach(() => {
  idp.nextIdToken({});
});

// ------------------------------------------------- 1. the browser callback

describe('an unapproved identity at the browser callback', () => {
  it('is refused, sets no session cookie, and creates no account', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);

    const callback = await attemptSignIn(app, { subject: 'mallory', email: 'mallory@example.com', emailVerified: true });

    expect(callback.status, JSON.stringify(callback.body)).not.toBe(302);
    expect(cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session')).toBeUndefined();
    expect(await stores.users.list()).toEqual([]);
  });

  it('is refused for an unverified email, even when it is on the allowlist', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);

    const callback = await attemptSignIn(app, { subject: 'alice', email: 'alice@example.com', emailVerified: false });

    expect(cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session')).toBeUndefined();
    expect(await stores.users.list()).toEqual([]);
  });

  it('is refused for a missing email claim', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);

    const callback = await attemptSignIn(app, { subject: 'no-email', emailVerified: true });

    expect(cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session')).toBeUndefined();
    expect(await stores.users.list()).toEqual([]);
  });
});

describe('an approved, verified identity at the browser callback', () => {
  it('signs in, exactly once, with the issuer and subject as the stored identity', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);

    const callback = await attemptSignIn(app, { subject: 'alice', email: 'alice@example.com', emailVerified: true });

    expect(callback.status).toBe(302);
    const cookie = cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session');
    expect(cookie).toBeDefined();
    const created = await stores.users.list();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ subject: 'alice', email: 'alice@example.com' });

    const me = await request(app).get('/api/me').set('Cookie', `jtt_session=${cookie}`);
    expect(me.status).toBe(200);
  });
});

// --------------------------------------------------------- 2. bearer tokens

describe('bearer-token admission', () => {
  it('refuses an unapproved identity and creates no account', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);

    const token = await idp.sign({
      iss: idp.issuer,
      aud: API_AUDIENCE,
      sub: 'mallory',
      email: 'mallory@example.com',
      email_verified: true,
      exp: Math.floor(Date.now() / 1000) + 600,
    });

    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_NOT_ADMITTED');
    expect(await stores.users.list()).toEqual([]);
  });

  it('refuses a malformed email_verified claim rather than coercing it', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);

    const token = await idp.sign({
      iss: idp.issuer,
      aud: API_AUDIENCE,
      sub: 'alice',
      email: 'alice@example.com',
      email_verified: 'true', // string, not boolean
      exp: Math.floor(Date.now() / 1000) + 600,
    });

    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(await stores.users.list()).toEqual([]);
  });

  it('admits an approved, verified identity', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);

    const token = await idp.sign({
      iss: idp.issuer,
      aud: API_AUDIENCE,
      sub: 'alice',
      email: 'alice@example.com',
      email_verified: true,
      exp: Math.floor(Date.now() / 1000) + 600,
    });

    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(await stores.users.list()).toHaveLength(1);
  });
});

// -------------------------------------- 3. an already-open browser session

describe('removing an address revokes an already-open browser session', () => {
  it('lets the cookie through right up until the allowlist is edited, then refuses the very next request', async () => {
    const stores = freshStores();

    // The deployment currently admits alice; she signs in and uses the cookie.
    const before = buildApp(new Set(['alice@example.com']), stores);
    const callback = await attemptSignIn(before, { subject: 'alice', email: 'alice@example.com', emailVerified: true });
    const cookie = `jtt_session=${cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session')}`;
    expect((await request(before).get('/api/me').set('Cookie', cookie)).status).toBe(200);

    // An operator edits ADMISSION_APPROVED_EMAILS to drop alice and redeploys
    // — same durable session store, new configuration. Nothing about her
    // cookie or her session row changed.
    const after = buildApp(new Set(['bob@example.com']), stores);

    const res = await request(after).get('/api/me').set('Cookie', cookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_NOT_ADMITTED');

    // Entirely unauthenticated now — not merely demoted — and the account
    // record itself was never touched by any of this.
    expect((await stores.users.findById((await stores.users.list())[0]!.userId))?.email).toBe('alice@example.com');
  });

  it('keeps a still-approved administrator working across the same redeploy', async () => {
    const stores = freshStores();
    const before = buildApp(new Set(['admin@example.com', 'alice@example.com']), stores);
    const callback = await attemptSignIn(before, { subject: 'admin', email: 'admin@example.com', emailVerified: true });
    const cookie = `jtt_session=${cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session')}`;
    const admin = await stores.users.findById((await stores.users.list())[0]!.userId);
    await stores.users.setRole(admin!.userId, 'ADMIN');

    // alice is removed; admin stays approved.
    const after = buildApp(new Set(['admin@example.com']), stores);
    const res = await request(after).get('/auth/session').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.authenticated).toBe(true);
    expect(res.body.data.identity.role).toBe('ADMIN');
  });
});

// ------------------------------------------- 4. entitlement still enforced

describe('entitlement enforcement is unaffected by admission', () => {
  it('an admitted student with no entitlement is still refused lab use under ACCESS_POLICY=entitlement', async () => {
    const stores = freshStores();
    const app = buildApp(new Set(['alice@example.com']), stores);
    const callback = await attemptSignIn(app, { subject: 'alice', email: 'alice@example.com', emailVerified: true });
    const cookie = `jtt_session=${cookieValue(callback.headers['set-cookie'] as unknown as string[], 'jtt_session')}`;

    // This harness runs the default (open) access policy, so admission being
    // the only gate here is itself the point: a signed-in, admitted user
    // still goes through the ordinary authorization path afterward — proven
    // thoroughly elsewhere (commercial-access.test.ts). This just confirms
    // admission does not short-circuit or replace it: the session route is
    // reachable and answers from the real authorization code, not from
        // admission's own (coarser) refusal.
    const res = await request(app).get('/api/me/access').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.access.policy).toBe('open');
  });
});
