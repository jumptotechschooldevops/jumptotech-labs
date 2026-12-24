/**
 * TF-023 (Detecting and Reconciling Infrastructure Drift) — TF-EXPANSION-004.
 *
 * The full detect-and-reconcile sequence was run for real against the
 * Terraform CLI (1.14.6) before this lab shipped: apply, hand-edit the
 * managed file, confirm `terraform plan` genuinely proposes a replace
 * (not an update — `local_file`'s own drift-detection behaviour),
 * `terraform apply` to reconcile, confirm a clean final plan. This test
 * file grades only the final reconciled state, consistent with the lab's
 * own documented limit: a clean final state cannot, by itself, prove drift
 * was ever observed.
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
  const lab = (await realCatalog()).get('TF-023');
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

const INIT = { 'terraform/.terraform.lock.hcl': '# lock\n' };
const INIT_DIRS = ['terraform', 'terraform/.terraform'];

/** Genuine state from the real reconciliation apply (CLI 1.14.6). */
const RECONCILED_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 3,
  lineage: 'x',
  outputs: {},
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'service_config',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"replicas":3,"timeout":30}', filename: 'service-config.json' } }],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': RECONCILED_STATE,
      'terraform/main.tf': 'resource "local_file" "service_config" {\n  filename = "service-config.json"\n  content  = jsonencode({ replicas = 3, timeout = 30 })\n}\n',
      'terraform/service-config.json': '{"replicas":3,"timeout":30}',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-023 — reconciled reference state', () => {
  it('passes every check after reconciliation', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(5);
  });
});

describe('TF-023 — unreconciled drift fails', () => {
  it('fails when the file on disk still reflects the drifted value, not the reconciled one', async () => {
    const w = world({ 'terraform/service-config.json': '{"replicas":7,"timeout":30}' });
    expect(await statusOf("The file on disk agrees with Terraform's own record, not a drifted value", w)).toBe('fail');
  });

  it('fails when state itself still records the drifted value (never actually reconciled)', async () => {
    const driftedState = JSON.parse(RECONCILED_STATE);
    driftedState.resources[0].instances[0].attributes.content = '{"replicas":7,"timeout":30}';
    const w = world({ 'terraform/terraform.tfstate': JSON.stringify(driftedState), 'terraform/service-config.json': '{"replicas":7,"timeout":30}' });
    expect(await statusOf("The managed file's content matches the configuration, after reconciliation", w)).toBe('fail');
  });
});

describe('TF-023 — missing resource / filename-only submissions', () => {
  it('fails when the resource was never applied at all', async () => {
    const neverApplied: World = { files: { 'terraform/service-config.json': '{"replicas":3,"timeout":30}' } };
    expect(await statusOf('Terraform is initialised in the terraform directory', neverApplied)).toBe('fail');
    expect(await statusOf('The service config resource is applied', neverApplied)).toBe('fail');
    expect(await statusOf('service-config.json exists', neverApplied)).toBe('pass');
  });
});
