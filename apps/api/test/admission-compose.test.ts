/**
 * Private-beta admission reaching the api container, through the real
 * compose files — not just through `loadAdmissionConfig` in isolation.
 *
 * A prior version of this change documented `ADMISSION_MODE` and
 * `ADMISSION_APPROVED_EMAILS` in `.env.example` and in a comment in
 * `docker-compose.production.yml`, but never actually wired either variable
 * into any service's `environment:` block — so no value an operator put in
 * `.env` ever reached the api process. `loadConfig`'s own fail-closed
 * defaults (`admission.test.ts`) were real, but unreachable in the shipped
 * stack: `ADMISSION_MODE` was always unset from the api's point of view, not
 * because it followed the production default on purpose, but because
 * nothing passed it through at all. This suite is the regression test for
 * that gap, and is run against the real compose YAML, not a copy of it.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAdmissionConfig } from '../src/config.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (file: string): string => readFileSync(path.join(REPO_ROOT, file), 'utf8');

/** One service's `environment:` entries from a compose file, comments ignored — same parse `database-transport.test.ts` uses. */
function composeEnvironment(file: string, service: string): Record<string, string> {
  const env: Record<string, string> = {};
  let inServices = false;
  let current: string | null = null;
  for (const line of read(file).split('\n')) {
    if (/^\S/.test(line)) {
      inServices = line.startsWith('services:');
      current = null;
      continue;
    }
    if (!inServices || /^\s*#/.test(line)) continue;
    const name = /^ {2}([a-z][a-z0-9_-]*):\s*$/.exec(line);
    if (name) {
      current = name[1]!;
      continue;
    }
    if (current !== service) continue;
    const entry = /^ {6}([A-Z][A-Z0-9_]*):\s*"?([^"#]*?)"?\s*$/.exec(line);
    if (entry) env[entry[1]!] = entry[2]!;
  }
  return env;
}

const COMPOSE_FILES = [
  'docker-compose.yml',
  'docker-compose.runtime.yml',
  'docker-compose.observability.yml',
  'docker-compose.production.yml',
];

const ALL_SERVICES = ['postgres', 'api', 'terminal', 'sandboxd', 'web', 'prometheus', 'alertmanager', 'grafana'];

describe('admission reaches the api container through the shipped compose files', () => {
  it('maps ADMISSION_MODE and ADMISSION_APPROVED_EMAILS from the environment, for the api, in the base file', () => {
    const api = composeEnvironment('docker-compose.yml', 'api');
    expect(api.ADMISSION_MODE).toBeDefined();
    expect(api.ADMISSION_APPROVED_EMAILS).toBeDefined();
    // `${ADMISSION_MODE:-...}` — read from the shell/.env, not a literal value
    // baked into the file. A literal here is exactly the "never commit a real
    // student address" rule this is guarding against.
    expect(api.ADMISSION_MODE).toMatch(/^\$\{ADMISSION_MODE:-/);
    expect(api.ADMISSION_APPROVED_EMAILS).toMatch(/^\$\{ADMISSION_APPROVED_EMAILS:-/);
  });

  it('gives no service but the api either admission variable', () => {
    for (const file of COMPOSE_FILES) {
      for (const service of ALL_SERVICES) {
        if (file === 'docker-compose.yml' && service === 'api') continue;
        const env = composeEnvironment(file, service);
        expect(Object.keys(env).filter((name) => name.startsWith('ADMISSION_')), `${file}:${service}`).toEqual([]);
      }
    }
  });

  it('never hardcodes a literal allowlist value anywhere in the shipped files — operator-supplied only', () => {
    for (const file of COMPOSE_FILES) {
      const text = read(file);
      // Every mention of either variable is a reference (`${ADMISSION_...}`,
      // in a shell snippet, or prose in a comment) — never `ADMISSION_MODE:
      // allowlist` or `ADMISSION_APPROVED_EMAILS: someone@...` typed as a
      // fixed value the way AUTH_MODE/PUBLIC_ORIGIN are deliberately pinned
      // in the production overlay.
      for (const match of text.matchAll(/^\s*(ADMISSION_MODE|ADMISSION_APPROVED_EMAILS):\s*(.+)$/gm)) {
        const value = match[2]!.trim();
        expect(value.startsWith('${') || value.startsWith('#'), `${file}: '${match[0]}'`).toBe(true);
      }
    }
  });

  it('is still fail-closed in production when the compose default (unset) is what loadConfig actually receives', () => {
    // docker-compose.yml's default is the empty string (`${ADMISSION_MODE:-}`),
    // exactly like ACCESS_POLICY just below it — "follow NODE_ENV". This
    // proves that specific default, fed through the real loader, still
    // refuses to start a production container with no approved addresses.
    expect(() => loadAdmissionConfig({ NODE_ENV: 'production', ADMISSION_MODE: '', ADMISSION_APPROVED_EMAILS: '' } as NodeJS.ProcessEnv)).toThrow(
      /ADMISSION_APPROVED_EMAILS/,
    );
  });
});

/*
 * `docker compose config` was run by hand against these exact files —
 * `docker compose -f docker-compose.yml -f docker-compose.runtime.yml
 * -f docker-compose.production.yml config`, with ADMISSION_MODE=allowlist
 * and ADMISSION_APPROVED_EMAILS=student1@example.com,student2@example.com
 * (plus the other required secrets) in the environment — and the resolved
 * `services.api.environment` carried both through unchanged:
 * `ADMISSION_MODE: allowlist` and
 * `ADMISSION_APPROVED_EMAILS: student1@example.com,student2@example.com`.
 * A unit test may not shell out to the `docker` CLI (`test-support`'s
 * host-execution guard — real infrastructure a test never asked for), so
 * that real resolution is recorded here rather than re-run on every
 * `npm test`; the static checks above are what actually runs in CI.
 */
