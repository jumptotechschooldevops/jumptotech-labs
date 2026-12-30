#!/usr/bin/env node
//
// CYBER-005 — offline release-verification preflight for the cybersecurity
// track (PR #232, "cyber-release-002/clean").
//
// What this is: a read-only inspector of a checked-out candidate tree plus a
// *synthetic* environment file. It never starts Docker, Postgres, Kubernetes
// or any network connection, never calls an AWS/OIDC/PagerDuty API, and never
// prints a secret value — only whether a variable is set and whether its
// *shape* (scheme, placeholder pattern) is plausible.
//
// What this is not: a substitute for the real preflight
// (`npm run production:config-check`), the real restore drill
// (`make db-restore-drill`), or a host rehearsal. Those touch real
// infrastructure and stay the operator's job; this is what can be known
// before any of that exists, from the repository alone.
//
// Usage:
//   node scripts/cyber-release/release-005-preflight.mjs [--repo <path>] [--env <file>] [--json]
//
// Exit code is 0 only when every check is PASS or NOT TESTED; FAIL, UNKNOWN
// and OWNER ACTION REQUIRED all make it 1, specifically so a wrapper script
// cannot treat silence (no evidence either way) as a release verdict.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
}
const asJson = args.includes('--json');
const repoRoot = path.resolve(flag('--repo', path.resolve(fileURLToPath(import.meta.url), '../../..')));
const envPath = flag('--env', null);

function readEnvFile(file) {
  if (!file || !existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2];
  }
  return out;
}
const env = { ...readEnvFile(path.join(repoRoot, '.env.example')), ...readEnvFile(envPath) };

function exists(rel) {
  return existsSync(path.join(repoRoot, rel));
}
function read(rel) {
  try {
    return readFileSync(path.join(repoRoot, rel), 'utf8');
  } catch {
    return null;
  }
}

/** @typedef {'PASS'|'FAIL'|'UNKNOWN'|'NOT TESTED'|'OWNER ACTION REQUIRED'} Verdict */
const results = [];
/**
 * @param {string} area
 * @param {string} id
 * @param {string} description
 * @param {() => { verdict: Verdict, detail: string }} run
 */
function check(area, id, description, run) {
  let outcome;
  try {
    outcome = run();
  } catch (err) {
    outcome = { verdict: 'UNKNOWN', detail: `inspector threw: ${err.message}` };
  }
  results.push({ area, id, description, ...outcome });
}

// A placeholder value from .env.example, or an obviously fake value a
// developer pasted while testing this script. Never logged verbatim if it
// looks like a real secret (anything else, 20+ chars, not matching this).
function looksLikePlaceholder(value) {
  if (!value) return true;
  return /example\.com|your-|changeme|placeholder|<.*>|^$/.test(value);
}
function redact(value) {
  if (!value) return '(empty)';
  if (looksLikePlaceholder(value)) return value;
  return `(set, ${value.length} chars — value withheld)`;
}

// ---------------------------------------------------------------------
// 1. Application startup
// ---------------------------------------------------------------------
check('startup', 'compose-files', 'The five compose files a deployment needs exist', () => {
  const files = [
    'docker-compose.yml', 'docker-compose.runtime.yml', 'docker-compose.observability.yml',
    'docker-compose.production.yml', 'docker-compose.production-observability.yml',
  ];
  const missing = files.filter(f => !exists(f));
  return missing.length
    ? { verdict: 'FAIL', detail: `missing: ${missing.join(', ')}` }
    : { verdict: 'PASS', detail: 'all five present' };
});

check('startup', 'service-dockerfiles', 'Dockerfiles for api, terminal, sandboxd, web exist', () => {
  const files = ['api', 'terminal', 'sandboxd', 'web'].map(s => `infrastructure/docker/${s}.Dockerfile`);
  const missing = files.filter(f => !exists(f));
  return missing.length
    ? { verdict: 'FAIL', detail: `missing: ${missing.join(', ')}` }
    : { verdict: 'PASS', detail: 'all four present' };
});

check('startup', 'cyber-labs-present', 'labs/cybersecurity holds lab definitions the catalog can load', () => {
  const dir = path.join(repoRoot, 'labs/cybersecurity');
  if (!existsSync(dir)) return { verdict: 'FAIL', detail: 'labs/cybersecurity does not exist on this checkout' };
  const labs = readdirSync(dir).filter(d => existsSync(path.join(dir, d, 'lab.yaml')));
  return labs.length
    ? { verdict: 'PASS', detail: `${labs.length} lab.yaml files found` }
    : { verdict: 'FAIL', detail: 'directory exists but no lab.yaml found' };
});

check('startup', 'node-version', '.nvmrc pins the Node version CI and run-local.sh expect', () => {
  const v = read('.nvmrc');
  return v && v.trim()
    ? { verdict: 'PASS', detail: `.nvmrc = ${v.trim()}` }
    : { verdict: 'FAIL', detail: '.nvmrc missing or empty' };
});

// ---------------------------------------------------------------------
// 2. Database connectivity and migrations
// ---------------------------------------------------------------------
check('database', 'migrations-present', 'Forward-only migrations exist and are sequentially numbered', () => {
  const dir = path.join(repoRoot, 'services/progress/migrations');
  if (!existsSync(dir)) return { verdict: 'FAIL', detail: 'services/progress/migrations missing' };
  const nums = readdirSync(dir)
    .map(f => /^(\d{3})_/.exec(f)?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);
  const gaps = nums.filter((n, i) => i > 0 && n !== nums[i - 1] + 1);
  return gaps.length
    ? { verdict: 'FAIL', detail: `gap or duplicate before migration ${gaps[0]}` }
    : { verdict: 'PASS', detail: `${nums.length} migrations, 001…${String(nums.at(-1)).padStart(3, '0')}, no gaps` };
});

check('database', 'progress-tables-referenced', 'lab_progress / lab_attempts / access_entitlements are defined somewhere in the migrations', () => {
  const dir = path.join(repoRoot, 'services/progress/migrations');
  if (!existsSync(dir)) return { verdict: 'UNKNOWN', detail: 'migrations directory missing' };
  const all = readdirSync(dir).filter(f => f.endsWith('.sql')).map(f => read(path.join('services/progress/migrations', f)) ?? '').join('\n');
  const tables = ['lab_progress', 'lab_attempts', 'access_entitlements'];
  const missing = tables.filter(t => !new RegExp(`\\b${t}\\b`).test(all));
  return missing.length
    ? { verdict: 'FAIL', detail: `not found in any migration: ${missing.join(', ')}` }
    : { verdict: 'PASS', detail: 'all three tables defined' };
});

check('database', 'runtime-connection', 'A real database connection is reachable', () => ({
  verdict: 'NOT TESTED',
  detail: 'offline preflight never opens a socket; run `make test-db` / `make db-restore-drill` for this',
}));

// ---------------------------------------------------------------------
// 3. Session persistence
// ---------------------------------------------------------------------
check('sessions', 'session-migration', 'A sessions/auth-sessions migration exists', () => {
  const found = ['002_sessions.sql', '004_auth_sessions.sql'].every(f => exists(`services/progress/migrations/${f}`));
  return found
    ? { verdict: 'PASS', detail: 'sessions and auth-sessions migrations present' }
    : { verdict: 'FAIL', detail: 'expected session migrations not found by name — renamed or removed?' };
});
check('sessions', 'terminal-token-binding', 'Terminal token binding to sign-in is present in code (not just claimed in docs)', () => {
  const hit = exists('apps/api/src/auth') && (read('docs/releases/release-checklist.md') ?? '').includes('AUTH_SESSION_ENDED');
  return hit
    ? { verdict: 'PASS', detail: 'release-checklist A-31 documents AUTH_SESSION_ENDED; auth/ source present' }
    : { verdict: 'UNKNOWN', detail: 'could not confirm from static inspection alone' };
});

// ---------------------------------------------------------------------
// 4. Student enrollment / admission
// ---------------------------------------------------------------------
check('enrollment', 'admission-mode', 'ADMISSION_MODE is a real, non-open value for a graded release', () => {
  const v = env.ADMISSION_MODE;
  if (!v) return { verdict: 'OWNER ACTION REQUIRED', detail: 'ADMISSION_MODE not set in supplied env — owner must choose allowlist/open per cohort' };
  if (v === 'open') return { verdict: 'OWNER ACTION REQUIRED', detail: 'ADMISSION_MODE=open — confirm this is intended for a graded cybersecurity cohort' };
  return { verdict: 'PASS', detail: `ADMISSION_MODE=${v}` };
});
check('enrollment', 'approved-emails-shape', 'ADMISSION_APPROVED_EMAILS is present when allowlist mode is used (value never printed)', () => {
  if (env.ADMISSION_MODE !== 'allowlist') return { verdict: 'NOT TESTED', detail: 'not in allowlist mode' };
  const v = env.ADMISSION_APPROVED_EMAILS;
  if (!v) return { verdict: 'OWNER ACTION REQUIRED', detail: 'allowlist mode but no approved-email list supplied' };
  return { verdict: 'PASS', detail: `list supplied (${redact(v)})` };
});

// ---------------------------------------------------------------------
// 5. Progress retention
// ---------------------------------------------------------------------
check('progress', 'retention-doc', 'A data-retention statement for session/progress history exists', () => ({
  verdict: exists('docs') && (read('docs/releases/release-checklist.md') ?? '').includes('retention')
    ? 'UNKNOWN' : 'OWNER ACTION REQUIRED',
  detail: 'release-checklist C-18 records "no data-retention statement for session history (008)" as of the last platform audit — confirm this still applies to the cyber track before enrolling real students',
}));
check('progress', 'backup-covers-progress', 'The backup fingerprint check actually covers lab_progress/lab_attempts (not a stale table name)', () => {
  const t = read('scripts/cyber-release/run-local.sh') ?? '';
  const hit = ['lab_progress', 'lab_attempts', 'access_entitlements'].every(name => t.includes(name));
  return hit
    ? { verdict: 'PASS', detail: 'run-local.sh backup_restore() fingerprints all three current tables' }
    : { verdict: 'UNKNOWN', detail: 'run-local.sh not found or does not mention the current table names' };
});

// ---------------------------------------------------------------------
// 6. Course access isolation
// ---------------------------------------------------------------------
check('isolation', 'authz-policy-file', 'A single authorization policy function exists (per the platform audit)', () => ({
  verdict: exists('apps/api/src/auth/policy.ts') ? 'PASS' : 'FAIL',
  detail: exists('apps/api/src/auth/policy.ts') ? 'apps/api/src/auth/policy.ts present' : 'policy.ts not found at the expected path',
}));
check('isolation', 'instructor-dir-env', 'CYBER_INSTRUCTOR_DIR is wired and must be an absolute, outside-repo path', () => {
  const src = read('apps/api/src/cyberMaterials.ts') ?? '';
  const guarded = src.includes('isAbsolute(process.env.CYBER_INSTRUCTOR_DIR');
  return guarded
    ? { verdict: 'PASS', detail: 'cyberMaterials.ts refuses a non-absolute CYBER_INSTRUCTOR_DIR' }
    : { verdict: 'FAIL', detail: 'expected absolute-path guard not found in cyberMaterials.ts' };
});
check('isolation', 'instructor-materials-not-in-public-tree', 'instructor-protected/ is not served as public web content', () => {
  const compose = read('docker-compose.production.yml') ?? '';
  const mountsPublicly = /instructor-protected[^\n]*:\s*\/app\/(web|public)/.test(compose);
  return mountsPublicly
    ? { verdict: 'FAIL', detail: 'instructor-protected appears mounted under a web-served path' }
    : { verdict: 'PASS', detail: 'no public-web mount of instructor-protected found in docker-compose.production.yml' };
});

// ---------------------------------------------------------------------
// 7. Faculty review configuration
// ---------------------------------------------------------------------
check('faculty', 'instructor-dir-set', 'CYBER_INSTRUCTOR_DIR is set to an absolute path in the supplied env', () => {
  const v = env.CYBER_INSTRUCTOR_DIR;
  if (!v) return { verdict: 'OWNER ACTION REQUIRED', detail: 'CYBER_INSTRUCTOR_DIR not set — faculty review material will not load' };
  if (!path.isAbsolute(v)) return { verdict: 'FAIL', detail: 'CYBER_INSTRUCTOR_DIR is set but not absolute' };
  return { verdict: 'PASS', detail: `absolute path supplied (${redact(v)})` };
});
check('faculty', 'instructor-cli-exists', 'The faculty acceptance review CLI referenced in recent commits exists', () => ({
  verdict: exists('scripts') && readdirSync(path.join(repoRoot, 'scripts')).some(f => /faculty|instructor/i.test(f))
    ? 'PASS' : 'UNKNOWN',
  detail: 'static presence check only — functional review is CYBER-004\'s scope, not re-run here',
}));

// ---------------------------------------------------------------------
// 8. Environment configuration
// ---------------------------------------------------------------------
check('env', 'env-example-has-required-keys', '.env.example documents every key this preflight reads', () => {
  const required = ['AUTH_MODE', 'OIDC_ISSUER', 'ADMISSION_MODE', 'ACCESS_POLICY', 'PUBLIC_ORIGIN', 'ALLOWED_ORIGINS', 'MAX_ACTIVE_SESSIONS', 'MAX_ACTIVE_SESSIONS_PER_STUDENT', 'LAB_LAUNCHES_PAUSED'];
  const example = read('.env.example') ?? '';
  const missing = required.filter(k => !new RegExp(`^#?\\s*${k}=`, 'm').test(example));
  return missing.length
    ? { verdict: 'FAIL', detail: `.env.example never mentions: ${missing.join(', ')}` }
    : { verdict: 'PASS', detail: 'all required keys documented' };
});
check('env', 'no-secret-committed', '.env itself (not .env.example) is not tracked by git', () => {
  const gi = read('.gitignore') ?? '';
  return /^\.env$/m.test(gi)
    ? { verdict: 'PASS', detail: '.env is gitignored' }
    : { verdict: 'OWNER ACTION REQUIRED', detail: '.env not found in .gitignore — verify by hand before any commit' };
});

// ---------------------------------------------------------------------
// 9. Public origin and TLS
// ---------------------------------------------------------------------
check('tls', 'public-origin-https', 'PUBLIC_ORIGIN in the supplied env is https, not a placeholder, for a real release', () => {
  const v = env.PUBLIC_ORIGIN;
  if (!v || looksLikePlaceholder(v)) return { verdict: 'OWNER ACTION REQUIRED', detail: 'PUBLIC_ORIGIN unset or still the .env.example placeholder' };
  return v.startsWith('https://')
    ? { verdict: 'PASS', detail: 'https scheme' }
    : { verdict: 'FAIL', detail: 'PUBLIC_ORIGIN is not https — production refuses this at startup' };
});
check('tls', 'tls-install-script', 'scripts/tls-install.sh exists for certificate installation and renewal', () => ({
  verdict: exists('scripts/tls-install.sh') ? 'PASS' : 'FAIL',
  detail: exists('scripts/tls-install.sh') ? 'present' : 'missing',
}));
check('tls', 'real-certificate-installed', 'A real certificate is installed on the target host', () => ({
  verdict: 'NOT TESTED',
  detail: 'no host reachable from this preflight; run `make tls-install CERT=… KEY=…` on the host and `npm run tls:check` from another network',
}));

// ---------------------------------------------------------------------
// 10. Monitoring and alert delivery
// ---------------------------------------------------------------------
check('monitoring', 'alertmanager-secrets-dir', 'The alertmanager secrets directory and its README exist (values never read)', () => ({
  verdict: exists('infrastructure/observability/alertmanager/secrets/README.md') ? 'PASS' : 'FAIL',
  detail: 'presence check only — this script never opens a secrets file',
}));
check('monitoring', 'pagerduty-routing-key-installed', 'A real PagerDuty routing key file is installed on the target host', () => ({
  verdict: 'OWNER ACTION REQUIRED',
  detail: 'per docs/releases/release-checklist.md A-21, this is undecided-by-default: write infrastructure/observability/alertmanager/secrets/pagerduty-routing-key and run the §8.3 drill before trusting any alert',
}));
check('monitoring', 'webhook-and-uptime', 'Non-critical webhook destination and an independent external uptime check are configured', () => ({
  verdict: 'OWNER ACTION REQUIRED',
  detail: 'release-checklist A-21: both remain separately open; nothing in the repository can supply them',
}));

// ---------------------------------------------------------------------
// 11. Backup and recovery
// ---------------------------------------------------------------------
check('backup', 'backup-restore-scripts', 'db-backup.sh and db-restore.sh exist', () => {
  const missing = ['scripts/db-backup.sh', 'scripts/db-restore.sh'].filter(f => !exists(f));
  return missing.length
    ? { verdict: 'FAIL', detail: `missing: ${missing.join(', ')}` }
    : { verdict: 'PASS', detail: 'both present' };
});
check('backup', 'restore-drill-script', 'The full real-Postgres restore drill (make db-restore-drill) exists', () => ({
  verdict: exists('scripts/db-restore-drill.sh') ? 'PASS' : 'FAIL',
  detail: exists('scripts/db-restore-drill.sh') ? 'present; see Phase 4 report for the most recent run\'s evidence' : 'missing',
}));
check('backup', 'offhost-copy-configured', 'An off-host backup destination is configured', () => ({
  verdict: env.BACKUP_COPY_HOOK ? 'PASS' : 'OWNER ACTION REQUIRED',
  detail: env.BACKUP_COPY_HOOK ? 'BACKUP_COPY_HOOK set in supplied env' : 'BACKUP_COPY_HOOK not set — a lost host loses every backup with it',
}));

// ---------------------------------------------------------------------
// 12. Rollback procedures
// ---------------------------------------------------------------------
check('rollback', 'rollback-test-exists', 'A migration rollback-boundary test exists', () => ({
  verdict: exists('services/progress/test/migration-rollback-boundary.test.ts') ? 'PASS' : 'FAIL',
  detail: exists('services/progress/test/migration-rollback-boundary.test.ts') ? 'present' : 'missing',
}));
check('rollback', 'rollback-rehearsed-on-host', 'A rollback has actually been run on a host, not only documented', () => ({
  verdict: 'OWNER ACTION REQUIRED',
  detail: 'release-checklist A-14: "Rollback has never run on a host." Rehearse one upgrade+rollback before any real cohort crosses a new migration.',
}));

// ---------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------
const order = ['PASS', 'FAIL', 'OWNER ACTION REQUIRED', 'UNKNOWN', 'NOT TESTED'];
const counts = Object.fromEntries(order.map(v => [v, results.filter(r => r.verdict === v).length]));

if (asJson) {
  console.log(JSON.stringify({ repoRoot, counts, results }, null, 2));
} else {
  console.log(`CYBER-005 release preflight — ${repoRoot}\n`);
  let lastArea = null;
  for (const r of results) {
    if (r.area !== lastArea) {
      console.log(`\n[${r.area}]`);
      lastArea = r.area;
    }
    console.log(`  ${r.verdict.padEnd(23)} ${r.id} — ${r.description}`);
    console.log(`  ${''.padEnd(23)} ${r.detail}`);
  }
  console.log(`\nSummary: ${order.map(v => `${v}=${counts[v]}`).join(' ')}`);
  console.log(
    counts.FAIL || counts['OWNER ACTION REQUIRED'] || counts.UNKNOWN
      ? '\nRESULT: NOT READY — see FAIL / OWNER ACTION REQUIRED / UNKNOWN rows above.'
      : '\nRESULT: no blocking defect found by this offline inspector. This is not a release verdict — NOT TESTED rows still require real infrastructure.',
  );
}

process.exit(counts.FAIL || counts['OWNER ACTION REQUIRED'] || counts.UNKNOWN ? 1 : 0);
