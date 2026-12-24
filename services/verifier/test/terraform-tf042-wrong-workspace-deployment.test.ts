/**
 * TF-042 (Incident: Wrong Workspace Deployment) — TF-EXPANSION-006.
 *
 * Genuine fixture: both workspaces' seeded `terraform.tfstate.d/<name>/
 * terraform.tfstate` files were captured from a real `terraform apply`
 * (confirmed by hand that Terraform discovers a pre-seeded
 * `terraform.tfstate.d/` directory with no prior `workspace new` call).
 * The reference recovery (re-applying `production` with its own
 * tfvars) genuinely fixes it without touching `staging`.
 */
import { describe, expect, it } from 'vitest';
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';
import { verifyLab } from '../src/index.js';
import type { SandboxPort } from '../src/sandbox-reader.js';

type World = { files: Record<string, string>; dirs?: string[] };

function port(world: World): SandboxPort {
  return {
    async read(relativePath) {
      if (world.dirs?.includes(relativePath)) {
        return { type: 'directory', mode: '755', owner: 'student', group: 'student', sizeBytes: 0 };
      }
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
  const lab = (await realCatalog()).get('TF-042');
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

const INIT_DIRS = [
  'terraform',
  'terraform/.terraform',
  'terraform/terraform.tfstate.d',
  'terraform/terraform.tfstate.d/staging',
  'terraform/terraform.tfstate.d/production',
];

function stateWith(environment: string, replicas: number) {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    outputs: {
      environment_name: { value: environment, type: 'string' },
      replica_count_output: { value: replicas, type: 'number' },
    },
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'app_config',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [{ schema_version: 0, attributes: { filename: `app-${environment}.json`, content: `{"environment":"${environment}","replicas":${replicas}}` } }],
      },
    ],
  });
}

const STAGING_CORRECT = stateWith('staging', 2);
const PRODUCTION_FIXED = stateWith('production', 6);
const PRODUCTION_STILL_WRONG = stateWith('staging', 2);

const PREVENTION_NOTE = `# Prevention

## Preventive control
A wrapper script that runs \`terraform workspace show\` and refuses to
continue unless it matches the environment name baked into the
-var-file path being passed to apply would have caught this before any
wrong apply ran.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/terraform.tfstate.d/staging/terraform.tfstate': STAGING_CORRECT,
      'terraform/terraform.tfstate.d/production/terraform.tfstate': PRODUCTION_FIXED,
      'PREVENTION.md': PREVENTION_NOTE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-042 — reference recovery, production fixed, staging untouched', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(8);
  });
});

describe('TF-042 — incident never actually fixed', () => {
  it('fails when production still holds staging values', async () => {
    const w = world({ 'terraform/terraform.tfstate.d/production/terraform.tfstate': PRODUCTION_STILL_WRONG });
    expect(await statusOf('production: the environment_name output now correctly reads production', w)).toBe('fail');
    expect(await statusOf('production: the replica count now correctly matches production.tfvars', w)).toBe('fail');
  });
});

describe('TF-042 — fix disturbed the untouched workspace', () => {
  it('fails when staging was accidentally changed while fixing production', async () => {
    const w = world({ 'terraform/terraform.tfstate.d/staging/terraform.tfstate': stateWith('production', 6) });
    expect(await statusOf('staging: untouched and still correct - the fix did not disturb the other workspace', w)).toBe('fail');
  });
});

describe('TF-042 — weak prevention control rejected', () => {
  it('fails when the note never engages with workspace selection specifically', async () => {
    const vagueNote = '# Prevention\n\n## Preventive control\nBe more careful and review changes before applying.\n';
    expect(await statusOf('The proposed control actually engages with workspace selection, not a generic process statement', world({ 'PREVENTION.md': vagueNote }))).toBe(
      'fail',
    );
  });
});

describe('TF-042 — filename-only submission', () => {
  it('fails every check with nothing applied', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The prevention note exists at the lab root', empty)).toBe('fail');
  });
});
