import { afterEach, expect, it, vi } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { buildBrowserSignIn } from '../src/auth/browser-sign-in.js';
import { OidcTokenVerifier } from '../src/auth/oidc.js';
import { loadConfig } from '../src/config.js';

afterEach(() => vi.unstubAllGlobals());

it('requests the configured context and requires it in signed ID and API tokens', async () => {
  const issuer = 'https://issuer.example.invalid';
  const acr = 'urn:school:assurance:step-up';
  const config = loadConfig({
    AUTH_MODE: 'oidc',
    OIDC_ISSUER: issuer,
    OIDC_AUDIENCE: 'labs-api',
    OIDC_CLIENT_ID: 'labs-browser',
    OIDC_CLIENT_SECRET: 'synthetic-test-only-client-secret',
    OIDC_REQUIRED_ACR: acr,
    OIDC_JWKS_URI: issuer + '/keys',
    PUBLIC_ORIGIN: 'https://labs.example.invalid',
    ALLOWED_ORIGINS: 'https://labs.example.invalid',
    TERMINAL_SESSION_SECRET: 'synthetic-test-only-terminal-secret',
  });
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const key = { ...await exportJWK(publicKey), kid: 'release-fixture', alg: 'ES256' };
  const providerFetch = vi.fn(async (url: string | URL) => {
    if (String(url) === issuer + '/.well-known/openid-configuration') {
      return Response.json({
        issuer,
        jwks_uri: issuer + '/keys',
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
      });
    }
    if (String(url) === issuer + '/keys') return Response.json({ keys: [key] });
    throw new Error('Unexpected synthetic provider request');
  });
  vi.stubGlobal('fetch', providerFetch);
  const { client, idTokenVerifier } = buildBrowserSignIn(config.auth);
  const authorization = new URL((await client!.authorizationRequest()).url);
  expect(authorization.searchParams.get('acr_values')).toBe(acr);
  expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');

  const apiVerifier = new OidcTokenVerifier(config.auth.oidc!);
  const token = (audience: string, claims: Record<string, unknown>) =>
    new SignJWT(claims).setProtectedHeader({ alg: 'ES256', kid: key.kid })
      .setIssuer(issuer).setAudience(audience).setSubject('synthetic-student')
      .setIssuedAt().setExpirationTime('5m').sign(privateKey);
  for (const [verifier, audience] of [[idTokenVerifier!, 'labs-browser'], [apiVerifier, 'labs-api']] as const) {
    await expect(verifier.verify(await token(audience, { acr }))).resolves
      .toMatchObject({ subject: 'synthetic-student' });
    for (const claims of [{}, { acr: 'urn:school:assurance:basic', amr: ['mfa'] }, { acr: [acr] }]) {
      await expect(verifier.verify(await token(audience, claims))).rejects
        .toMatchObject({ code: 'AUTH_INVALID_TOKEN' });
    }
  }
});
