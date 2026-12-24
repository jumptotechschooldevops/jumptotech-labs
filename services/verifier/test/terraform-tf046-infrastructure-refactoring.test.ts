/**
 * TF-046 (Interview Challenge: Terraform Infrastructure Refactoring) — TF-EXPANSION-007.
 *
 * Genuine fixture: confirmed by hand that applying the three-block
 * starter, then replacing it with one for_each-driven resource plus
 * three moved blocks, plans "0 to add, 0 to change, 0 to destroy" —
 * the migration this lab asks for is genuinely zero-churn.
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
  const lab = (await realCatalog()).get('TF-046');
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

const REFACTORED_MAIN = `
locals {
  services = {
    checkout  = { replicas = 2 }
    inventory = { replicas = 4 }
    billing   = { replicas = 1 }
  }
}

resource "local_file" "service_config" {
  for_each = local.services
  filename = "config/\${each.key}.json"
  content  = jsonencode({ service = each.key, replicas = each.value.replicas })
}
`;

const UNREFACTORED_MAIN = `
resource "local_file" "checkout_config" {
  filename = "config/checkout.json"
  content  = jsonencode({ service = "checkout", replicas = 2 })
}
resource "local_file" "inventory_config" {
  filename = "config/inventory.json"
  content  = jsonencode({ service = "inventory", replicas = 4 })
}
resource "local_file" "billing_config" {
  filename = "config/billing.json"
  content  = jsonencode({ service = "billing", replicas = 1 })
}
`;

function stateWith(keys: Array<[string, string, number]>) {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'service_config',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: keys.map(([key, service, replicas]) => ({
          index_key: key,
          schema_version: 0,
          attributes: { filename: `config/${key}.json`, content: `{"replicas":${replicas},"service":"${service}"}` },
        })),
      },
    ],
  });
}

const REFERENCE_STATE = stateWith([
  ['checkout', 'checkout', 2],
  ['inventory', 'inventory', 4],
  ['billing', 'billing', 1],
]);

const DECISIONS_NOTE = `# Decisions

for_each lets one resource block scale to any number of services without
copy-pasting a new block each time.

How I confirmed nothing was destroyed: ran terraform plan after adding
the moved blocks, and it reported 0 to add, 0 to change, 0 to destroy.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/main.tf': REFACTORED_MAIN,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'DECISIONS.md': DECISIONS_NOTE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-046 — reference refactor, zero churn', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(10);
  });
});

describe('TF-046 — refactor never performed', () => {
  it('fails the instance-count and old-block-removal checks', async () => {
    const w = world({ 'terraform/main.tf': UNREFACTORED_MAIN, 'terraform/terraform.tfstate': '{"version":4,"terraform_version":"1.14.6","resources":[]}' });
    expect(await statusOf('Exactly three instances exist under the single refactored resource', w)).toBe('fail');
    expect(await statusOf('The old checkout_config block is genuinely gone, not left alongside the new one', w)).toBe('fail');
  });
});

describe('TF-046 — new resource added without removing the old blocks', () => {
  it('fails the old-block-removal checks even if the new resource also exists', async () => {
    const w = world({ 'terraform/main.tf': REFACTORED_MAIN + UNREFACTORED_MAIN });
    expect(await statusOf('The old checkout_config block is genuinely gone, not left alongside the new one', w)).toBe('fail');
    expect(await statusOf('The old inventory_config block is genuinely gone, not left alongside the new one', w)).toBe('fail');
    expect(await statusOf('The old billing_config block is genuinely gone, not left alongside the new one', w)).toBe('fail');
  });
});

describe('TF-046 — filename-only submission', () => {
  it('fails every check with nothing done', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The decision record exists at the lab root', empty)).toBe('fail');
  });
});
