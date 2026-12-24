/**
 * TF-010 (Troubleshooting a Broken Configuration) — implemented in
 * TF-EXPANSION-003 on top of the module-aware state addressing
 * TF-EXPANSION-002 shipped.
 *
 * The reference-solution fixture is genuine: all five seeded faults
 * (a variable type incompatible with its own default, a resource-reference
 * typo, a missing required module argument, a reference to a nonexistent
 * attribute, and a typo'd local-value reference) were fixed one at a time
 * against the real Terraform CLI (1.14.6), confirming each fix surfaces
 * the next fault exactly as the lab's hints describe — see
 * docs/terraform-expansion/13-tf010-troubleshooting-lab.md for the full
 * transcript. The resulting `terraform.tfstate` below is the genuine
 * output of that corrected configuration's `terraform apply`.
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
  const lab = (await realCatalog()).get('TF-010');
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
const INIT_DIRS = ['terraform', 'terraform/.terraform', 'terraform/modules', 'terraform/modules/audit'];

const CORRECTED_MAIN = `
locals {
  service_label = upper(var.service_name)
  summary_line  = "\${local.service_label} is live"
}

resource "local_file" "settings" {
  filename = "settings.json"
  content = jsonencode({
    service     = var.service_name
    environment = var.environment
  })
}

resource "local_file" "runbook" {
  filename = "runbook.md"
  content  = "Runbook for \${local_file.settings.filename}\\n\${local.summary_line}\\n"
}

module "audit" {
  source = "./modules/audit"

  environment    = var.environment
  retention_days = 30
}
`;

const OUTPUTS_TF = `
output "settings_path" {
  value = local_file.settings.filename
}
output "audit_policy_path" {
  value = module.audit.policy_path
}
`;

/** Genuine state from `terraform init && terraform apply` against the corrected configuration (CLI 1.14.6). */
const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 3,
  lineage: 'd927fae9-8fa8-bc55-3a3f-01d5dd6e9bbb',
  outputs: {
    audit_policy_path: { value: 'audit-prod.json', type: 'string' },
    settings_path: { value: 'settings.json', type: 'string' },
  },
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'runbook',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        {
          schema_version: 0,
          attributes: { content: 'Runbook for settings.json\nLEDGER-API is live\n', filename: 'runbook.md' },
          dependencies: ['local_file.settings'],
        },
      ],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'settings',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { schema_version: 0, attributes: { content: '{"environment":"prod","service":"ledger-api"}', filename: 'settings.json' } },
      ],
    },
    {
      module: 'module.audit',
      mode: 'managed',
      type: 'local_file',
      name: 'audit_policy',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { schema_version: 0, attributes: { content: '{"environment":"prod","retention_days":30}', filename: 'audit-prod.json' } },
      ],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': CORRECTED_MAIN,
      'terraform/outputs.tf': OUTPUTS_TF,
      'terraform/settings.json': '{"environment":"prod","service":"ledger-api"}',
      'terraform/runbook.md': 'Runbook for settings.json\nLEDGER-API is live\n',
      'terraform/audit-prod.json': '{"environment":"prod","retention_days":30}',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-010 — corrected reference solution', () => {
  it('passes every check against the genuine applied state', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(16);
  });
});

describe('TF-010 — deleting broken resources instead of repairing them does not pass', () => {
  // Genuine state from a real apply of exactly this shortcut: the runbook
  // and the audit module deleted outright, keeping only the one resource
  // that was never broken, with outputs hand-typed to mimic the missing
  // module's result.
  const DELETE_MAIN = `
resource "local_file" "settings" {
  filename = "settings.json"
  content  = jsonencode({ service = "ledger-api", environment = "prod" })
}
`;
  const DELETE_OUTPUTS = `
output "settings_path" {
  value = local_file.settings.filename
}
output "audit_policy_path" {
  value = "audit-prod.json"
}
`;
  const DELETE_STATE = JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    serial: 1,
    lineage: 'delete-cheat',
    outputs: {
      settings_path: { value: 'settings.json', type: 'string' },
      audit_policy_path: { value: 'audit-prod.json', type: 'string' },
    },
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'settings',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [{ schema_version: 0, attributes: { content: '{"service":"ledger-api","environment":"prod"}', filename: 'settings.json' } }],
      },
    ],
  });
  const w = world({ 'terraform/main.tf': DELETE_MAIN, 'terraform/outputs.tf': DELETE_OUTPUTS, 'terraform/terraform.tfstate': DELETE_STATE });
  delete w.files['terraform/runbook.md'];
  delete w.files['terraform/audit-prod.json'];

  it('fails the runbook and audit-module checks', async () => {
    expect(await statusOf('The runbook resource is applied', w)).toBe('fail');
    expect(await statusOf("The audit module's policy resource is applied", w)).toBe('fail');
    expect(await statusOf('runbook.md was created', w)).toBe('fail');
    expect(await statusOf('audit-prod.json was created', w)).toBe('fail');
  });

  it('fails the hardcoded-output check specifically — a typed-in value is not a reference to the audit module', async () => {
    expect(await statusOf('The audit_policy_path output is derived from the audit module', w)).toBe('fail');
  });
});

describe('TF-010 — hardcoded outputs cannot substitute for the intended resource relationships', () => {
  it('a settings_path output typed in as a literal fails, even with the right value and a real settings resource', async () => {
    const literalOutputs = `
output "settings_path" {
  value = "settings.json"
}
output "audit_policy_path" {
  value = module.audit.policy_path
}
`;
    expect(
      await statusOf(
        'The settings_path output is derived from the settings resource',
        world({ 'terraform/outputs.tf': literalOutputs }),
      ),
    ).toBe('fail');
  });
});

describe('TF-010 — incorrect resource attributes and missing module scope fail', () => {
  it('fails when the settings content does not carry the correct values', async () => {
    const wrongState = JSON.parse(REFERENCE_STATE);
    wrongState.resources.find((r: { name: string }) => r.name === 'settings').instances[0].attributes.content =
      '{"environment":"staging","service":"ledger-api"}';
    expect(
      await statusOf(
        'The settings record the correct service and environment',
        world({ 'terraform/terraform.tfstate': JSON.stringify(wrongState) }),
      ),
    ).toBe('fail');
  });

  it('fails when the audit policy resource is at the root instead of inside module.audit', async () => {
    const rootScopedState = JSON.parse(REFERENCE_STATE);
    delete rootScopedState.resources.find((r: { name: string }) => r.name === 'audit_policy').module;
    expect(
      await statusOf(
        "The audit module's policy resource is applied",
        world({ 'terraform/terraform.tfstate': JSON.stringify(rootScopedState) }),
      ),
    ).toBe('fail');
  });

  it('fails when the module is not given the required retention_days', async () => {
    const noRetention = CORRECTED_MAIN.replace('\n  retention_days = 30', '');
    expect(
      await statusOf(
        'The audit module is given the 30-day retention period the policy requires',
        world({ 'terraform/main.tf': noRetention }),
      ),
    ).toBe('fail');
  });
});

describe('TF-010 — filename-only submission', () => {
  it('fails every state- and config-based check with no Terraform run at all', async () => {
    const filenameOnly: World = {
      files: {
        'terraform/settings.json': '{"environment":"prod","service":"ledger-api"}',
        'terraform/runbook.md': 'Runbook for settings.json\nLEDGER-API is live\n',
        'terraform/audit-prod.json': '{"environment":"prod","retention_days":30}',
      },
    };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('The service settings resource is applied', filenameOnly)).toBe('fail');
    expect(await statusOf("The audit module's policy resource is applied", filenameOnly)).toBe('fail');
    // Never the discriminator.
    expect(await statusOf('settings.json was created', filenameOnly)).toBe('pass');
  });
});
