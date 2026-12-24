/**
 * TF-044 (Incident: Silent Terraform Output Regression) — TF-EXPANSION-006.
 *
 * Confirmed by hand against the real Terraform CLI before this lab
 * shipped: `try(jsondecode(resource.content).typo_key, 0)` applies
 * cleanly with no error or warning, and silently returns the fallback
 * forever — a reference to an undeclared *resource* fails loudly
 * (verified separately and rejected as a design), but a typo'd *key*
 * inside a dynamic `jsondecode()` object is a runtime lookup `try()`
 * genuinely, silently swallows.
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
  const lab = (await realCatalog()).get('TF-044');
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

const FIXED_OUTPUTS_TF = `output "manifest_path" {
  value = local_file.service_manifest_v2.filename
}

output "manifest_replicas" {
  value = try(jsondecode(local_file.service_manifest_v2.content).replicas, 0)
}
`;

const BROKEN_OUTPUTS_TF = `output "manifest_path" {
  value = local_file.service_manifest_v2.filename
}

output "manifest_replicas" {
  value = try(jsondecode(local_file.service_manifest_v2.content).replica_count, 0)
}
`;

function stateWith(replicas: unknown) {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    outputs: {
      manifest_path: { value: 'generated/service-manifest.json', type: 'string' },
      manifest_replicas: { value: replicas, type: 'number' },
    },
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'service_manifest_v2',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [{ schema_version: 0, attributes: { filename: 'generated/service-manifest.json', content: '{"replicas":3,"region":"eu-west-1","service":"checkout-api"}' } }],
      },
    ],
  });
}

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/outputs.tf': FIXED_OUTPUTS_TF,
      'terraform/terraform.tfstate': stateWith(3),
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-044 — reference recovery, the lookup itself was fixed', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(4);
  });
});

describe('TF-044 — incident never actually fixed', () => {
  it('fails when the typo and the silent fallback are both still present', async () => {
    const w = world({ 'terraform/outputs.tf': BROKEN_OUTPUTS_TF, 'terraform/terraform.tfstate': stateWith(0) });
    expect(await statusOf("manifest_replicas now correctly reports the resource's real applied replica count", w)).toBe('fail');
    expect(await statusOf('The typo\'d key is gone from outputs.tf, not just coincidentally overridden', w)).toBe('fail');
  });
});

describe('TF-044 — hardcoded instead of actually fixed', () => {
  it('fails the config check even though the output value happens to be right', async () => {
    const hardcoded = `output "manifest_path" {
  value = local_file.service_manifest_v2.filename
}

output "manifest_replicas" {
  value = try(jsondecode(local_file.service_manifest_v2.content).replica_count, 3)
}
`;
    const w = world({ 'terraform/outputs.tf': hardcoded, 'terraform/terraform.tfstate': stateWith(3) });
    expect(await statusOf("manifest_replicas now correctly reports the resource's real applied replica count", w)).toBe('pass');
    expect(await statusOf('The typo\'d key is gone from outputs.tf, not just coincidentally overridden', w)).toBe('fail');
  });
});

describe('TF-044 — never applied', () => {
  it('fails init and output checks with nothing done', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialized in the terraform directory', empty)).toBe('fail');
    expect(await statusOf("manifest_replicas now correctly reports the resource's real applied replica count", empty)).toBe('fail');
  });
});
