/**
 * TF-013 (Count and for_each) — TF-EXPANSION-004.
 *
 * Genuine fixture: produced by `terraform init && terraform apply`
 * (CLI 1.14.6) against this lab's own reference solution. Exercises the
 * new `terraform_resource_instance_count` handler and the existing
 * `terraform_resource_attribute_equals` with both a numeric count index
 * and a string for_each key.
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
  const lab = (await realCatalog()).get('TF-013');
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

/** Genuine state from `terraform init && terraform apply` (CLI 1.14.6). */
const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 1,
  lineage: 'x',
  outputs: {
    replica_filenames: { value: ['cache-node-0.json', 'cache-node-1.json', 'cache-node-2.json'], type: ['tuple', ['string', 'string', 'string']] },
    configured_applications: { value: ['backend', 'frontend', 'inventory', 'payments'], type: ['list', 'string'] },
  },
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'replica',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { index_key: 0, schema_version: 0, attributes: { content: '{"index":0,"role":"cache"}', filename: 'cache-node-0.json' } },
        { index_key: 1, schema_version: 0, attributes: { content: '{"index":1,"role":"cache"}', filename: 'cache-node-1.json' } },
        { index_key: 2, schema_version: 0, attributes: { content: '{"index":2,"role":"cache"}', filename: 'cache-node-2.json' } },
      ],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'app_config',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { index_key: 'frontend', schema_version: 0, attributes: { content: '{"app":"frontend","port":3000,"replicas":2}', filename: 'frontend.json' } },
        { index_key: 'backend', schema_version: 0, attributes: { content: '{"app":"backend","port":8080,"replicas":3}', filename: 'backend.json' } },
        { index_key: 'payments', schema_version: 0, attributes: { content: '{"app":"payments","port":8443,"replicas":2}', filename: 'payments.json' } },
        { index_key: 'inventory', schema_version: 0, attributes: { content: '{"app":"inventory","port":8090,"replicas":1}', filename: 'inventory.json' } },
      ],
    },
  ],
});

const REFERENCE_MAIN = `
variable "applications" {
  type = map(object({ port = number, replicas = number }))
  default = {
    frontend  = { port = 3000, replicas = 2 }
    backend   = { port = 8080, replicas = 3 }
    payments  = { port = 8443, replicas = 2 }
    inventory = { port = 8090, replicas = 1 }
  }
}
resource "local_file" "replica" {
  count    = 3
  filename = "cache-node-\${count.index}.json"
  content  = jsonencode({ index = count.index, role = "cache" })
}
resource "local_file" "app_config" {
  for_each = var.applications
  filename = "\${each.key}.json"
  content  = jsonencode({ app = each.key, port = each.value.port, replicas = each.value.replicas })
}
output "replica_filenames" { value = [for r in local_file.replica : r.filename] }
output "configured_applications" { value = sort(keys(var.applications)) }
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/cache-node-0.json': '{"index":0,"role":"cache"}',
      'terraform/frontend.json': '{"app":"frontend","port":3000,"replicas":2}',
      'terraform/inventory.json': '{"app":"inventory","port":8090,"replicas":1}',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-013 — reference solution', () => {
  it('passes every check against the genuine applied state', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(13);
  });
});

describe('TF-013 — duplicated individually-declared resources are rejected', () => {
  it('three separately-named resources never satisfy the iteration-based instance-count check', async () => {
    const duplicatedState = JSON.stringify({
      version: 4,
      terraform_version: '1.14.6',
      serial: 1,
      lineage: 'dup',
      outputs: {},
      resources: [
        { mode: 'managed', type: 'local_file', name: 'cache_node_0', provider: 'p', instances: [{ schema_version: 0, attributes: { content: '{}', filename: 'cache-node-0.json' } }] },
        { mode: 'managed', type: 'local_file', name: 'cache_node_1', provider: 'p', instances: [{ schema_version: 0, attributes: { content: '{}', filename: 'cache-node-1.json' } }] },
        { mode: 'managed', type: 'local_file', name: 'cache_node_2', provider: 'p', instances: [{ schema_version: 0, attributes: { content: '{}', filename: 'cache-node-2.json' } }] },
      ],
    });
    const w = world({ 'terraform/terraform.tfstate': duplicatedState });
    expect(await statusOf('Exactly three cache nodes were created by one iterated resource', w)).toBe('fail');
    expect(await statusOf('The first cache node is addressed by its numeric index', w)).toBe('fail');
  });
});

describe('TF-013 — incorrect / incomplete submissions', () => {
  it('fails when only 2 of 3 cache nodes were created', async () => {
    const onlyTwoState = JSON.parse(REFERENCE_STATE);
    onlyTwoState.resources.find((r: { name: string }) => r.name === 'replica').instances.pop();
    expect(
      await statusOf(
        'Exactly three cache nodes were created by one iterated resource',
        world({ 'terraform/terraform.tfstate': JSON.stringify(onlyTwoState) }),
      ),
    ).toBe('fail');
  });

  it('fails when an application config has the wrong values', async () => {
    const wrongState = JSON.parse(REFERENCE_STATE);
    const appConfig = wrongState.resources.find((r: { name: string }) => r.name === 'app_config');
    appConfig.instances.find((i: { index_key: string }) => i.index_key === 'frontend').attributes.content =
      '{"app":"frontend","port":9999,"replicas":2}';
    expect(
      await statusOf(
        'The frontend config carries its own values, addressed by name',
        world({ 'terraform/terraform.tfstate': JSON.stringify(wrongState) }),
      ),
    ).toBe('fail');
  });

  it('fails when a required application (inventory) is missing entirely', async () => {
    const missingState = JSON.parse(REFERENCE_STATE);
    const appConfig = missingState.resources.find((r: { name: string }) => r.name === 'app_config');
    appConfig.instances = appConfig.instances.filter((i: { index_key: string }) => i.index_key !== 'inventory');
    const w = world({ 'terraform/terraform.tfstate': JSON.stringify(missingState) });
    delete w.files['terraform/inventory.json'];
    expect(await statusOf('Exactly four application configs were created by one iterated resource', w)).toBe('fail');
  });

  it('filename-only submission fails every state-based check', async () => {
    const filenameOnly: World = {
      files: {
        'terraform/cache-node-0.json': '{"index":0,"role":"cache"}',
        'terraform/frontend.json': '{"app":"frontend","port":3000,"replicas":2}',
        'terraform/inventory.json': '{"app":"inventory","port":8090,"replicas":1}',
      },
    };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('Exactly three cache nodes were created by one iterated resource', filenameOnly)).toBe('fail');
    expect(await statusOf('cache-node-0.json was created', filenameOnly)).toBe('pass');
  });
});
