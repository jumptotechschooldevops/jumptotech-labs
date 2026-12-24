/**
 * TF-041 (Incident: Sensitive Data Exposure) — TF-EXPANSION-006.
 *
 * Genuine fixture: the starter's `database_password_output` genuinely
 * prints the fictional training value in plain text on a real
 * `terraform apply` — confirmed by hand before this lab shipped. The
 * fixed configuration (both the variable and the output marked
 * `sensitive = true`) genuinely redacts it to `<sensitive>`.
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
  const lab = (await realCatalog()).get('TF-041');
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

const INIT_DIRS = ['terraform', 'terraform/.terraform'];

const FIXED_MAIN = `
variable "service_name" {
  type    = string
  default = "fintrust-ledger"
}
variable "database_password" {
  type      = string
  default   = "training-fixture-value-never-real"
  sensitive = true
}
resource "local_file" "service_manifest" {
  filename = "service-manifest.json"
  content  = jsonencode({ service = var.service_name })
}
output "service_name_output" {
  value = var.service_name
}
output "database_password_output" {
  value     = var.database_password
  sensitive = true
}
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  outputs: {
    service_name_output: { value: 'fintrust-ledger', type: 'string' },
    database_password_output: { value: 'training-fixture-value-never-real', type: 'string', sensitive: true },
  },
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'service_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"service":"fintrust-ledger"}', filename: 'service-manifest.json' } }],
    },
  ],
});

const REFERENCE_NOTE = `# Incident note

## Exposure window
Every apply run before this fix printed the password in plain text to
whatever log captured it. Marking the value sensitive now does not
retroactively redact logs already captured before the fix - those
already have the real value in them.

## What sensitive does not fix
sensitive = true changes what the CLI displays. It does not remove the
value from terraform.tfstate, which still records it in plain text and
must be protected as a secret in its own right.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/main.tf': FIXED_MAIN,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'INCIDENT-NOTE.md': REFERENCE_NOTE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-041 — reference fix, genuinely closed leak', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(8);
  });
});

describe('TF-041 — leak never actually closed', () => {
  it('fails when the variable was never marked sensitive', async () => {
    const onlyOutputFixed = FIXED_MAIN.replace(
      'default   = "training-fixture-value-never-real"\n  sensitive = true\n}',
      'default   = "training-fixture-value-never-real"\n}',
    );
    expect(
      await statusOf('The database_password variable is now marked sensitive', world({ 'terraform/main.tf': onlyOutputFixed })),
    ).toBe('fail');
  });

  it('fails when the output was never marked sensitive, even if the variable was (reads real state, not config)', async () => {
    const stateWithUnmarkedOutput = JSON.parse(REFERENCE_STATE);
    stateWithUnmarkedOutput.outputs.database_password_output.sensitive = false;
    expect(
      await statusOf(
        'The database_password_output output is now marked sensitive',
        world({ 'terraform/terraform.tfstate': JSON.stringify(stateWithUnmarkedOutput) }),
      ),
    ).toBe('fail');
  });
});

describe('TF-041 — incorrect incident reasoning', () => {
  it('fails when the note never mentions the state file still holding the real value', async () => {
    const wrongNote = REFERENCE_NOTE.replace('terraform.tfstate', 'nowhere at all');
    expect(await statusOf('The note correctly names the state file as still holding the real value', world({ 'INCIDENT-NOTE.md': wrongNote }))).toBe(
      'fail',
    );
  });

  it('fails placeholder text', async () => {
    const w = world({ 'INCIDENT-NOTE.md': 'Lorem ipsum dolor sit amet terraform.tfstate.' });
    expect(await statusOf('The note is genuinely written, not placeholder text', w)).toBe('fail');
  });
});

describe('TF-041 — filename-only submission', () => {
  it('fails every check with nothing applied', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The incident note exists at the lab root', empty)).toBe('fail');
  });
});
