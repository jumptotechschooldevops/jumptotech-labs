/**
 * TF-038 (Incident: for_each Key Migration Failure) — TF-EXPANSION-006.
 *
 * Genuine fixture: a real three-service, index-keyed `for_each` was
 * applied, then migrated to a name-keyed `for_each` with two `moved`
 * blocks for the surviving services. The real plan genuinely reported
 * "0 to add, 0 to change, 1 to destroy" — confirmed on the real CLI
 * before this lab shipped. State and plan JSON below are trimmed from
 * that real run.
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
  const lab = (await realCatalog()).get('TF-038');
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

function stateWith(instances: Array<{ key: string; filename: string }>) {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'service_config',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: instances.map((i) => ({
          schema_version: 0,
          index_key: i.key,
          attributes: { filename: i.filename, content: `{"name":"${i.key}"}` },
        })),
      },
    ],
  });
}

const MIGRATED_STATE = stateWith([
  { key: 'checkout-api', filename: 'config/checkout-api.json' },
  { key: 'inventory-api', filename: 'config/inventory-api.json' },
]);

const UNMIGRATED_STATE = stateWith([
  { key: '0', filename: 'config/legacy-batch.json' },
  { key: '1', filename: 'config/checkout-api.json' },
  { key: '2', filename: 'config/inventory-api.json' },
]);

/** Genuine exported migration plan JSON, trimmed from a real `terraform show -json`. */
const REFERENCE_PLAN_JSON = JSON.stringify({
  format_version: '1.2',
  resource_changes: [
    { address: 'local_file.service_config["0"]', change: { actions: ['delete'] } },
    {
      address: 'local_file.service_config["checkout-api"]',
      previous_address: 'local_file.service_config["1"]',
      change: { actions: ['no-op'] },
    },
    {
      address: 'local_file.service_config["inventory-api"]',
      previous_address: 'local_file.service_config["2"]',
      change: { actions: ['no-op'] },
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/terraform.tfstate': MIGRATED_STATE,
      'terraform/migration-plan.json': REFERENCE_PLAN_JSON,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-038 — reference migration, genuinely zero unwanted churn', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(8);
  });
});

describe('TF-038 — migration never performed', () => {
  it('fails the instance-count and name-keyed checks when state is still index-keyed with three instances', async () => {
    const w = world({ 'terraform/terraform.tfstate': UNMIGRATED_STATE });
    expect(await statusOf('Exactly two instances remain - the decommissioned service and nothing else was lost or duplicated', w)).toBe(
      'fail',
    );
    expect(await statusOf('checkout-api survived the migration at a stable, name-keyed address', w)).toBe('fail');
  });
});

describe('TF-038 — unwanted churn not actually avoided', () => {
  it('fails when the migration plan shows a create (recreation happened instead of a clean move)', async () => {
    const churnPlan = REFERENCE_PLAN_JSON.replace('"no-op"', '"create"');
    expect(await statusOf('The migration plan proposes no unexpected creates', world({ 'terraform/migration-plan.json': churnPlan }))).toBe(
      'fail',
    );
  });

  it('fails when the plan never saved at all', async () => {
    const w = world();
    delete w.files['terraform/migration-plan.json'];
    expect(await statusOf('The migration plan was saved and exported as JSON evidence', w)).toBe('fail');
  });
});

describe('TF-038 — filename-only submission', () => {
  it('fails every check with nothing applied', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('Exactly two instances remain - the decommissioned service and nothing else was lost or duplicated', empty)).toBe(
      'fail',
    );
  });
});
