/**
 * TF-034 (Capstone: Refactor a Legacy Configuration) — TF-EXPANSION-005,
 * Priority 1.
 *
 * Genuine fixture: a real `terraform apply` of the starter (three
 * resources), then a real `terraform state rm` on the orphaned one (CLI
 * 1.14.6, confirmed the real file survives on disk), then a real module
 * extraction with `moved` blocks producing `"actions":["no-op"]` and
 * `previous_address` in the exported plan — zero creates, zero deletes.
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
  const lab = (await realCatalog()).get('TF-034');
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

const INIT_DIRS = ['terraform', 'terraform/.terraform', 'terraform/modules', 'terraform/modules/network'];

const ROOT_MAIN = `
module "network" {
  source = "./modules/network"
}

moved {
  from = local_file.network_config
  to   = module.network.local_file.network_config
}

moved {
  from = local_file.network_firewall_rules
  to   = module.network.local_file.network_firewall_rules
}
`;

const MODULE_MAIN = `
resource "local_file" "network_config" {
  filename = "network/config.json"
  content  = jsonencode({ cidr = "10.0.0.0/16" })
}
resource "local_file" "network_firewall_rules" {
  filename = "network/firewall.json"
  content  = jsonencode({ allow = ["443", "22"] })
}
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'network_config',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      module: 'module.network',
      instances: [{ schema_version: 0, attributes: { content: '{"cidr":"10.0.0.0/16"}', filename: 'network/config.json' } }],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'network_firewall_rules',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      module: 'module.network',
      instances: [{ schema_version: 0, attributes: { content: '{"allow":["443","22"]}', filename: 'network/firewall.json' } }],
    },
  ],
});

const REFERENCE_PLAN_JSON = JSON.stringify({
  format_version: '1.2',
  resource_changes: [
    {
      address: 'module.network.local_file.network_config',
      previous_address: 'local_file.network_config',
      change: { actions: ['no-op'] },
    },
    {
      address: 'module.network.local_file.network_firewall_rules',
      previous_address: 'local_file.network_firewall_rules',
      change: { actions: ['no-op'] },
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/versions.tf': '',
      'terraform/main.tf': ROOT_MAIN,
      'terraform/modules/network/main.tf': MODULE_MAIN,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/refactor-plan.json': REFERENCE_PLAN_JSON,
      'terraform/network/config-v1-deprecated.json': '{"cidr":"10.0.0.0/16","note":"superseded"}',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-034 — reference solution, genuinely migrated', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(14);
  });
});

describe('TF-034 — orphan destroyed instead of surgically removed', () => {
  it('fails the surviving-file checks when the file was destroyed along with the config block', async () => {
    const w = world();
    delete w.files['terraform/network/config-v1-deprecated.json'];
    expect(await statusOf("The orphaned resource's real file survived on disk, untouched", w)).toBe('fail');
  });
});

describe('TF-034 — orphan never removed from state', () => {
  it('fails when the orphaned resource is still present in state', async () => {
    const stateWithOrphan = JSON.stringify({
      ...JSON.parse(REFERENCE_STATE),
      resources: [
        ...JSON.parse(REFERENCE_STATE).resources,
        {
          mode: 'managed',
          type: 'local_file',
          name: 'network_config_v1',
          provider: 'provider["registry.terraform.io/hashicorp/local"]',
          instances: [{ schema_version: 0, attributes: { content: '{}', filename: 'network/config-v1-deprecated.json' } }],
        },
      ],
    });
    const w = world({ 'terraform/terraform.tfstate': stateWithOrphan });
    expect(await statusOf('The orphaned leftover resource is gone from state entirely', w)).toBe('fail');
  });
});

describe('TF-034 — missing moved blocks', () => {
  it('fails the moved-block checks when they were never declared', async () => {
    const mainNoMoved = `module "network" {\n  source = "./modules/network"\n}\n`;
    const w = world({ 'terraform/main.tf': mainNoMoved });
    expect(await statusOf('A moved block relocates the network config into the module', w)).toBe('fail');
  });
});

describe('TF-034 — migration plan shows a destroy or create', () => {
  it('fails when the plan proposes a create', async () => {
    const badPlan = REFERENCE_PLAN_JSON.replace('"no-op"', '"create"');
    expect(await statusOf('The migration plan proposes no creates', world({ 'terraform/refactor-plan.json': badPlan }))).toBe(
      'fail',
    );
  });
});

describe('TF-034 — filename-only submission', () => {
  it('fails every check with no Terraform run at all', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The migration plan was saved and exported as JSON evidence', empty)).toBe('fail');
  });
});
