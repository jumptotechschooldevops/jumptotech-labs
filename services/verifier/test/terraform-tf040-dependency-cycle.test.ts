/**
 * TF-040 (Incident: Terraform Dependency Cycle) — TF-EXPANSION-006.
 *
 * Genuine fixture: two `local_file` resources each reading the other's
 * `filename` directly genuinely fail `terraform validate` with
 * `Cycle: local_file.secondary, local_file.primary` — confirmed on the
 * real CLI before this lab shipped. The reference fix (both deriving
 * from one shared `locals.pairing_id`) genuinely applies.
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
  const lab = (await realCatalog()).get('TF-040');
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
locals {
  pairing_id = "pair-ledger-001"
}

resource "local_file" "primary" {
  filename = "primary.json"
  content = jsonencode({ role = "primary", pairing_id = local.pairing_id })
}

resource "local_file" "secondary" {
  filename = "secondary.json"
  content = jsonencode({ role = "secondary", pairing_id = local.pairing_id })
}
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'primary',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"pairing_id":"pair-ledger-001","role":"primary"}', filename: 'primary.json' } }],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'secondary',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"pairing_id":"pair-ledger-001","role":"secondary"}', filename: 'secondary.json' } }],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/main.tf': FIXED_MAIN,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-040 — reference fix, cycle genuinely broken', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(5);
  });
});

describe('TF-040 — cycle never actually broken', () => {
  it('fails terraform_initialized when the cyclic config is still in place', async () => {
    const cyclicMain = `
resource "local_file" "primary" {
  filename = "primary.json"
  content  = jsonencode({ role = "primary", peer = local_file.secondary.filename })
}
resource "local_file" "secondary" {
  filename = "secondary.json"
  content  = jsonencode({ role = "secondary", peer = local_file.primary.filename })
}
`;
    const w: World = { files: { 'terraform/main.tf': cyclicMain } };
    expect(await statusOf('Terraform is initialised — the cycle was broken and the configuration genuinely loads', w)).toBe(
      'fail',
    );
  });
});

describe('TF-040 — shortcut fixes rejected', () => {
  it('fails when one side of the real relationship was deleted instead of fixed', async () => {
    const onlyPrimary = JSON.parse(REFERENCE_STATE);
    onlyPrimary.resources = [onlyPrimary.resources[0]];
    expect(
      await statusOf(
        'The secondary record still exists - the cycle was not fixed by deleting it',
        world({ 'terraform/terraform.tfstate': JSON.stringify(onlyPrimary) }),
      ),
    ).toBe('fail');
  });

  it('fails when the pairing information was hardcoded instead of derived from a shared value', async () => {
    const hardcodedMain = FIXED_MAIN.replace(
      'content = jsonencode({ role = "primary", pairing_id = local.pairing_id })',
      'content = jsonencode({ role = "primary", pairing_id = "pair-ledger-001" })',
    );
    expect(
      await statusOf(
        "The primary record's pairing information is derived from a shared local value, not from reading the secondary resource",
        world({ 'terraform/main.tf': hardcodedMain }),
      ),
    ).toBe('fail');
  });
});

describe('TF-040 — filename-only submission', () => {
  it('fails every check with nothing applied', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised — the cycle was broken and the configuration genuinely loads', empty)).toBe(
      'fail',
    );
    expect(await statusOf('The primary record still exists - the cycle was not fixed by deleting it', empty)).toBe('fail');
  });
});
