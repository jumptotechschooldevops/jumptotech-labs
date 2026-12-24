/**
 * TF-032 (Capstone: Build a Three-Tier Local Environment) — TF-EXPANSION-005,
 * Priority 1. The roadmap's designated "full exemplar" capstone.
 *
 * Genuine fixture: real `terraform init && terraform apply` (CLI 1.14.6)
 * against this lab's own reference solution. State below is trimmed from
 * that real run — real `dependencies` arrays, a real `random_id` hex value,
 * a real passing `check_results` entry.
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
  const lab = (await realCatalog()).get('TF-032');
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

const VARIABLES_TF = `
variable "environment_name" {
  type    = string
  default = "demo"
}
variable "replica_count" {
  type    = number
  default = 3
}
`;

function stateWith(options: { appDependsOnConfig: boolean; auditDependsOnApp: boolean; hasCheck: boolean }) {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    serial: 5,
    resources: [
      {
        mode: 'managed',
        type: 'random_id',
        name: 'config_fingerprint',
        provider: 'provider["registry.terraform.io/hashicorp/random"]',
        instances: [{ schema_version: 0, attributes: { byte_length: 4, hex: '97d18626', id: 'l9GGJg' } }],
      },
      {
        mode: 'managed',
        type: 'local_file',
        name: 'app_manifest',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [
          {
            schema_version: 0,
            attributes: {
              content: '{"config_fingerprint":"97d18626","name":"demo-app","replicas":3}',
              filename: 'app/manifest.json',
              id: '37823b7d3be6ae43268d1ec3f0833f4271c6fb06',
            },
            dependencies: options.appDependsOnConfig ? ['random_id.config_fingerprint'] : [],
          },
        ],
      },
      {
        mode: 'managed',
        type: 'local_file',
        name: 'audit_policy',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [
          {
            schema_version: 0,
            attributes: {
              content: '{"retention_days":30,"source_manifest":"app/manifest.json"}',
              filename: 'audit/policy.json',
              id: 'e67ce24667dff43e56e6e1ba709fdcd24123de0a',
            },
            dependencies: options.auditDependsOnApp
              ? ['local_file.app_manifest', 'random_id.config_fingerprint']
              : ['random_id.config_fingerprint'],
          },
        ],
      },
    ],
    outputs: {
      app_manifest_path: { value: 'app/manifest.json', type: 'string' },
      audit_policy_path: { value: 'audit/policy.json', type: 'string' },
      config_fingerprint: { value: '97d18626', type: 'string' },
      replica_count: { value: 3, type: 'number' },
    },
    check_results: options.hasCheck
      ? [{ object_kind: 'check', config_addr: 'check.audit_retention', status: 'pass', objects: [{ object_addr: 'check.audit_retention', status: 'pass' }] }]
      : null,
  });
}

const REFERENCE_MAIN = `
locals {
  name_prefix = "\${var.environment_name}-app"
}
resource "random_id" "config_fingerprint" { byte_length = 4 }
resource "local_file" "config" {
  filename = "config/\${var.environment_name}.json"
  content  = jsonencode({ environment = var.environment_name, fingerprint = random_id.config_fingerprint.hex })
}
resource "local_file" "app_manifest" {
  filename = "app/manifest.json"
  content  = jsonencode({ name = local.name_prefix, replicas = var.replica_count, config_fingerprint = random_id.config_fingerprint.hex })
}
resource "local_file" "audit_policy" {
  filename = "audit/policy.json"
  content  = jsonencode({ retention_days = 30, source_manifest = local_file.app_manifest.filename })
}
check "audit_retention" {
  assert {
    condition     = jsondecode(local_file.audit_policy.content).retention_days >= 30
    error_message = "Audit retention must be at least 30 days."
  }
}
output "config_fingerprint"  { value = random_id.config_fingerprint.hex }
output "app_manifest_path"   { value = local_file.app_manifest.filename }
output "audit_policy_path"   { value = local_file.audit_policy.filename }
output "replica_count"       { value = var.replica_count }
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/versions.tf': '',
      'terraform/variables.tf': VARIABLES_TF,
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/terraform.tfstate': stateWith({ appDependsOnConfig: true, auditDependsOnApp: true, hasCheck: true }),
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-032 — reference three-tier solution', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(12);
  });
});

describe('TF-032 — missing check block', () => {
  it('fails only the check requirement, everything else intact', async () => {
    const mainNoCheck = REFERENCE_MAIN.replace(/check "audit_retention" \{[\s\S]*?\n\}\n/, '');
    const w = world({ 'terraform/main.tf': mainNoCheck, 'terraform/terraform.tfstate': stateWith({ appDependsOnConfig: true, auditDependsOnApp: true, hasCheck: false }) });
    expect(await statusOf('An audit_retention check block asserts the retention invariant', w)).toBe('fail');
    expect(await statusOf('Output config_fingerprint is derived from the fingerprint resource', w)).toBe('pass');
  });
});

describe("TF-032 — a tier's reference removed from config (still applies, local_file has no real ordering)", () => {
  it('fails the reference check even though the resource itself still applied', async () => {
    const mainHardcoded = REFERENCE_MAIN.replace(
      'config_fingerprint = random_id.config_fingerprint.hex',
      'config_fingerprint = "hardcoded-not-a-reference"',
    );
    const w = world({ 'terraform/main.tf': mainHardcoded });
    expect(await statusOf("The app tier's manifest genuinely references the config tier's fingerprint", w)).toBe('fail');
  });

  it('fails the audit-to-app reference check specifically', async () => {
    const mainHardcoded = REFERENCE_MAIN.replace(
      'source_manifest = local_file.app_manifest.filename',
      'source_manifest = "app/manifest.json"',
    );
    const w = world({ 'terraform/main.tf': mainHardcoded });
    expect(await statusOf("The audit tier genuinely references the app tier's manifest path", w)).toBe('fail');
  });
});

describe('TF-032 — filename-only submission', () => {
  it('fails every check with no Terraform run at all', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf("The config tier's fingerprint resource is applied", empty)).toBe('fail');
  });
});
