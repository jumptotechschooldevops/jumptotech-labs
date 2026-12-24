/**
 * TF-045 (Incident: Terraform State Committed to Git) — TF-EXPANSION-006.
 *
 * No `git` binary exists in the sandbox image, so this lab represents the
 * incident entirely as seeded files (`terraform.tfstate`, `.gitignore`,
 * `COMMIT-HISTORY.txt`) rather than a real repository, and grades purely
 * against existing filesystem-content requirement types. All values are
 * synthetic training fixtures.
 */
import { describe, expect, it } from 'vitest';
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';
import { verifyLab } from '../src/index.js';
import type { SandboxPort } from '../src/sandbox-reader.js';

type World = { files: Record<string, string> };

function port(world: World): SandboxPort {
  return {
    async read(relativePath) {
      const content = world.files[relativePath];
      if (content === undefined) return null;
      return { type: 'file', mode: '644', owner: 'student', group: 'student', sizeBytes: content.length, content };
    },
    async list(dir, opts) {
      const prefix = `${dir}/`;
      return Object.keys(world.files)
        .filter((p) => p.startsWith(prefix))
        .map((p) => p.slice(prefix.length))
        .filter((n) => !n.includes('/') && (!opts?.suffix || n.endsWith(opts.suffix)));
    },
  };
}

async function checksFor(world: World) {
  const lab = (await realCatalog()).get('TF-045');
  const result = await verifyLab({ lab, namespace: 'jtt-lab-000000000001', sandbox: port(world) });
  expect(result.error).toBeUndefined();
  return result.checks;
}

async function statusOf(label: string, world: World) {
  const checks = await checksFor(world);
  const found = checks.filter((c) => c.label === label);
  expect(found, label).toHaveLength(1);
  return found[0]!.status;
}

const FIXED_GITIGNORE = `node_modules/
*.log
.DS_Store
*.tfstate
*.tfstate.backup
.terraform/
`;

const STALE_GITIGNORE = `node_modules/
*.log
.DS_Store
`;

const COMPLETE_RESPONSE = `# Incident Response

## Incident summary
terraform.tfstate was committed to this repository three times, exposing a database credential in plaintext.

## Business impact
Everyone with read access to this repository, and the CI runner, has had access to the exposed value for five weeks.

## Root cause
.gitignore never excluded Terraform's own state and working directory files, so every commit since the first picked up terraform.tfstate.

## Credential rotation plan
The exposed db_admin_password must be rotated at the real database immediately; the old value must never be reused.

## State protection going forward
.gitignore now excludes *.tfstate and .terraform/, and backends should move to a remote backend with access control.

## Why we do not rewrite history
Rewriting history does not undo the exposure once a repository may already be cloned or shared elsewhere - anyone with an existing clone still has the old commits regardless of what main looks like afterward.

## Communication plan
Notify the security team and the repository's other contributors that this credential must be treated as compromised and rotated.
`;

const VAGUE_RESPONSE = COMPLETE_RESPONSE.replace('db_admin_password', 'the credential')
  .replace('rotated at the real database immediately; the old value must never be reused.', 'handled appropriately.')
  .replace('compromised and rotated.', 'compromised.')
  .replace(
    'Rewriting history does not undo the exposure once a repository may already be cloned or shared elsewhere - anyone with an existing clone still has the old commits regardless of what main looks like afterward.',
    'We decided not to rewrite history because it is risky.',
  );

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform.tfstate': '{}',
      '.gitignore': FIXED_GITIGNORE,
      'COMMIT-HISTORY.txt': 'commit 9c4f2e1\n',
      'INCIDENT-RESPONSE.md': COMPLETE_RESPONSE,
      ...overrides,
    },
  };
}

describe('TF-045 — reference recovery, gitignore fixed and response complete', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(14);
  });
});

describe('TF-045 — gitignore never fixed', () => {
  it('fails both gitignore checks', async () => {
    const w = world({ '.gitignore': STALE_GITIGNORE });
    expect(await statusOf('.gitignore now excludes Terraform state files', w)).toBe('fail');
    expect(await statusOf('.gitignore now excludes the Terraform working directory', w)).toBe('fail');
  });
});

describe('TF-045 — response missing entirely', () => {
  it('fails every response-content check', async () => {
    const w = world();
    delete w.files['INCIDENT-RESPONSE.md'];
    expect(await statusOf('The incident response document exists at the lab root', w)).toBe('fail');
    expect(await statusOf('The rotation plan specifically names the exposed credential', w)).toBe('fail');
  });
});

describe('TF-045 — vague, generic response rejected', () => {
  it('fails the specific-engagement checks even though every heading is present', async () => {
    const w = world({ 'INCIDENT-RESPONSE.md': VAGUE_RESPONSE });
    expect(await statusOf('The response has a credential rotation plan section', w)).toBe('pass');
    expect(await statusOf('The rotation plan specifically names the exposed credential', w)).toBe('fail');
    expect(await statusOf('The rotation plan actually says the credential must be rotated', w)).toBe('fail');
    expect(await statusOf('The history-rewriting section specifically engages with a repository already being cloned or shared', w)).toBe('fail');
  });
});

describe('TF-045 — placeholder text rejected', () => {
  it('fails the genuine-content check', async () => {
    const w = world({ 'INCIDENT-RESPONSE.md': `${COMPLETE_RESPONSE}\n\nLorem ipsum dolor sit amet.\n` });
    expect(await statusOf('The response is genuinely written, not placeholder text', w)).toBe('fail');
  });
});
