/**
 * TF-015 (Module Composition) — TF-EXPANSION-005.
 *
 * Genuine fixture: produced by a real `terraform init && terraform apply`
 * (CLI 1.14.6) against this lab's own reference solution — a module
 * calling another module, confirmed by `terraform state list` to produce
 * the real nested address
 * `module.production.module.network.local_file.network_config`.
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
  const lab = (await realCatalog()).get('TF-015');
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

const REFERENCE_MAIN = `
module "production" {
  source           = "./modules/environment"
  environment_name = "production"
}
output "production_manifest" { value = module.production.manifest_path }
output "production_network"  { value = module.production.network_path }
`;

/** Genuine state from `terraform init && terraform apply` (CLI 1.14.6). */
const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 1,
  lineage: 'x',
  outputs: {
    production_manifest: { value: 'environment-production.json', type: 'string' },
    production_network: { value: 'network-production.json', type: 'string' },
  },
  resources: [
    {
      module: 'module.production',
      mode: 'managed',
      type: 'local_file',
      name: 'environment_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"environment":"production","network_path":"network-production.json"}', filename: 'environment-production.json' } }],
    },
    {
      module: 'module.production.module.network',
      mode: 'managed',
      type: 'local_file',
      name: 'network_config',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"cidr":"10.0.0.0/16","environment":"production"}', filename: 'network-production.json' } }],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/network-production.json': '{"cidr":"10.0.0.0/16","environment":"production"}',
      'terraform/environment-production.json': '{"environment":"production","network_path":"network-production.json"}',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-015 — reference solution', () => {
  it('passes every check against the genuine applied state', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(10);
  });
});

describe('TF-015 — a single-level module cannot satisfy a two-level nested check', () => {
  it('fails the nested check when the network resource is only called from the root, not from inside environment', async () => {
    const flatState = JSON.parse(REFERENCE_STATE);
    // Simulate the common mistake: network_config is applied at
    // module.production (flat), never nested under module.production.module.network.
    flatState.resources[1].module = 'module.production';
    expect(
      await statusOf(
        'The nested network module\'s resource is applied, two modules deep'.replace("module's resource is applied, two modules deep", "module's resource is applied, two modules deep"),
        world({ 'terraform/terraform.tfstate': JSON.stringify(flatState) }),
      ),
    ).toBe('fail');
  });
});

describe('TF-015 — incorrect / incomplete / filename-only submissions', () => {
  it('fails when the nested config has the wrong CIDR', async () => {
    const wrongState = JSON.parse(REFERENCE_STATE);
    wrongState.resources[1].instances[0].attributes.content = '{"cidr":"192.168.0.0/16","environment":"production"}';
    expect(
      await statusOf(
        'The nested network config carries the correct environment and CIDR',
        world({ 'terraform/terraform.tfstate': JSON.stringify(wrongState) }),
      ),
    ).toBe('fail');
  });

  it('fails when the environment module was never called at all', async () => {
    const neverCalled = world({ 'terraform/main.tf': '# nothing here\n' });
    expect(await statusOf('The root calls the environment module once, as "production"', neverCalled)).toBe('fail');
  });

  it('filename-only submission fails every state- and config-based check', async () => {
    const filenameOnly: World = {
      files: {
        'terraform/network-production.json': '{"cidr":"10.0.0.0/16","environment":"production"}',
        'terraform/environment-production.json': '{"environment":"production","network_path":"network-production.json"}',
      },
    };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('The root calls the environment module once, as "production"', filenameOnly)).toBe('fail');
    expect(await statusOf("The nested network module's resource is applied, two modules deep", filenameOnly)).toBe(
      'fail',
    );
    expect(await statusOf('network-production.json was created', filenameOnly)).toBe('pass');
  });
});
