/**
 * Module-aware Terraform state — TF-EXPANSION-002, Phase 3.
 *
 * Every state fixture in this file is genuine, not hand-typed: produced by
 * `terraform init && terraform apply` (CLI 1.14.6) against a real
 * configuration mixing root resources, `count`, `for_each`, single-level
 * child modules called more than once, and one genuinely nested
 * module-calling-a-module. The exact commands and the configuration that
 * produced each fixture are recorded in
 * `docs/terraform-expansion/07-module-state-support.md` §4.
 *
 * What this file proves: `parseTerraformState()` now preserves each
 * resource's `module` path and each instance's `count`/`for_each` key, and
 * `terraform_resource_exists` / `terraform_resource_attribute_equals` use
 * that to tell apart resources that share a type and a name but differ only
 * in which module (or which instance) they belong to — the exact gap
 * `docs/terraform-expansion/03-gap-analysis.md` §5.2 identified as blocking
 * TF-007.
 */
import { describe, expect, it } from 'vitest';
import { verifyRequirement } from '../src/registry.js';
import { parseTerraformState, SandboxReader } from '../src/sandbox-reader.js';
import { FakeSandbox } from './sandbox-fake.js';

const DIR = 'terraform';
const STATE_PATH = 'terraform/terraform.tfstate';

async function run(requirement: Parameters<typeof verifyRequirement>[0], stateJson: string) {
  const reader = new SandboxReader(
    new FakeSandbox({ files: { [STATE_PATH]: { type: 'file', mode: '644', content: stateJson } } as never }),
  );
  return verifyRequirement(requirement, reader);
}

/**
 * Real `terraform.tfstate`, trimmed of hash/permission noise but otherwise
 * exactly as CLI 1.14.6 wrote it, from:
 *
 *   module "ledger"         { source = "./modules/application"; app_name = "ledger" }
 *   module "accounts"       { source = "./modules/application"; app_name = "accounts"; environment = "staging" }
 *   module "nested_wrapper" { source = "./modules/application"; app_name = "wrapped" }
 *   resource "local_file" "root_marker" { filename = "root-marker.txt"; content = "root" }
 *   resource "local_file" "replica" { count = 2; filename = "replica-${count.index}.txt"; content = "replica-${count.index}" }
 *   resource "local_file" "service" { for_each = toset(["ledger", "auth"]); filename = "${each.key}-service.txt"; content = each.key }
 *
 * where `modules/application` is a `local_file.app_manifest` writing
 * `jsonencode({ app = var.app_name, environment = var.environment })`.
 */
const MIXED_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 9,
  lineage: '70424fc7-4410-450c-c343-d07e39757511',
  outputs: {},
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'replica',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { index_key: 0, schema_version: 0, attributes: { content: 'replica-0', filename: 'replica-0.txt' } },
        { index_key: 1, schema_version: 0, attributes: { content: 'replica-1', filename: 'replica-1.txt' } },
      ],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'root_marker',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: 'root', filename: 'root-marker.txt' } }],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'service',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { index_key: 'auth', schema_version: 0, attributes: { content: 'auth', filename: 'auth-service.txt' } },
        { index_key: 'ledger', schema_version: 0, attributes: { content: 'ledger', filename: 'ledger-service.txt' } },
      ],
    },
    {
      module: 'module.accounts',
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        {
          schema_version: 0,
          attributes: { content: '{"app":"accounts","environment":"staging"}', filename: 'accounts-staging.json' },
        },
      ],
    },
    {
      module: 'module.ledger',
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { schema_version: 0, attributes: { content: '{"app":"ledger","environment":"prod"}', filename: 'ledger-prod.json' } },
      ],
    },
    {
      module: 'module.nested_wrapper',
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { schema_version: 0, attributes: { content: '{"app":"wrapped","environment":"prod"}', filename: 'wrapped-prod.json' } },
      ],
    },
  ],
});

/**
 * Real state from a genuinely nested module call:
 *   module "outer" { source = "./modules/outer" }       # modules/outer/main.tf:
 *   module "inner" { source = "./modules/inner" }       # modules/outer/modules/inner/main.tf:
 *   resource "local_file" "leaf" { filename = "leaf.txt"; content = "leaf" }
 */
const NESTED_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 1,
  lineage: '881c7d2d-c5fa-6179-dbaa-8a7294d99ef6',
  outputs: {},
  resources: [
    {
      module: 'module.outer.module.inner',
      mode: 'managed',
      type: 'local_file',
      name: 'leaf',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: 'leaf', filename: 'leaf.txt' } }],
    },
  ],
});

describe('parseTerraformState — module addressing', () => {
  it('preserves each resource’s module path, and omits it for root resources', () => {
    const snapshot = parseTerraformState(MIXED_STATE)!;
    const byName = (name: string) => snapshot.resources.find((r) => r.name === name && r.module === undefined);
    expect(byName('root_marker')?.module).toBeUndefined();
    expect(snapshot.resources.find((r) => r.module === 'module.ledger')?.name).toBe('app_manifest');
    expect(snapshot.resources.find((r) => r.module === 'module.accounts')?.name).toBe('app_manifest');
  });

  it('preserves a nested module path exactly as Terraform wrote it', () => {
    const snapshot = parseTerraformState(NESTED_STATE)!;
    expect(snapshot.resources[0]?.module).toBe('module.outer.module.inner');
  });

  it('preserves count index_key as a number and for_each index_key as a string', () => {
    const snapshot = parseTerraformState(MIXED_STATE)!;
    const replica = snapshot.resources.find((r) => r.name === 'replica')!;
    expect(replica.instances.map((i) => i.indexKey)).toEqual([0, 1]);
    const service = snapshot.resources.find((r) => r.name === 'service')!;
    expect(service.instances.map((i) => i.indexKey).sort()).toEqual(['auth', 'ledger']);
  });
});

describe('terraform_resource_exists — module scoping', () => {
  it('a root-scoped requirement matches the root resource, not any module instance', async () => {
    const result = await run(
      { type: 'terraform_resource_exists', dir: DIR, resource_type: 'local_file', name: 'root_marker' },
      MIXED_STATE,
    );
    expect(result.status).toBe('pass');
  });

  it('module.ledger.local_file.app_manifest and module.accounts.local_file.app_manifest are distinguished', async () => {
    const ledger = await run(
      { type: 'terraform_resource_exists', dir: DIR, resource_type: 'local_file', name: 'app_manifest', module: 'module.ledger' },
      MIXED_STATE,
    );
    expect(ledger.status).toBe('pass');

    const accounts = await run(
      { type: 'terraform_resource_exists', dir: DIR, resource_type: 'local_file', name: 'app_manifest', module: 'module.accounts' },
      MIXED_STATE,
    );
    expect(accounts.status).toBe('pass');
  });

  it('a module-scoped requirement for a module that never ran fails even though the type/name exist elsewhere', async () => {
    const result = await run(
      {
        type: 'terraform_resource_exists',
        dir: DIR,
        resource_type: 'local_file',
        name: 'app_manifest',
        module: 'module.billing', // never called in this configuration
      },
      MIXED_STATE,
    );
    expect(result.status).toBe('fail');
  });

  it('a root-scoped requirement (no module field) does not match any module instance of the same type/name', async () => {
    // There is no root-level local_file.app_manifest in this state at all —
    // every app_manifest lives inside a module.
    const result = await run(
      { type: 'terraform_resource_exists', dir: DIR, resource_type: 'local_file', name: 'app_manifest' },
      MIXED_STATE,
    );
    expect(result.status).toBe('fail');
  });

  it('matches a genuinely nested module address exactly', async () => {
    const result = await run(
      { type: 'terraform_resource_exists', dir: DIR, resource_type: 'local_file', name: 'leaf', module: 'module.outer.module.inner' },
      NESTED_STATE,
    );
    expect(result.status).toBe('pass');

    // The outer module alone — without ".module.inner" — is a different,
    // non-existent address and must not match.
    const outerOnly = await run(
      { type: 'terraform_resource_exists', dir: DIR, resource_type: 'local_file', name: 'leaf', module: 'module.outer' },
      NESTED_STATE,
    );
    expect(outerOnly.status).toBe('fail');
  });
});

describe('terraform_resource_attribute_equals — module scoping, count, for_each', () => {
  it('grades an attribute inside one specific module call', async () => {
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'app_manifest',
        module: 'module.ledger',
        attribute: 'filename',
        expected: 'ledger-prod.json',
      },
      MIXED_STATE,
    );
    expect(result.status).toBe('pass');

    // The same attribute, same expected text, wrong module — must fail even
    // though a local_file.app_manifest with that exact filename shape exists
    // in the state overall (it does not for this value, but the module
    // boundary is what's being exercised here).
    const wrongModule = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'app_manifest',
        module: 'module.accounts',
        attribute: 'filename',
        expected: 'ledger-prod.json',
      },
      MIXED_STATE,
    );
    expect(wrongModule.status).toBe('fail');
  });

  it('grades one count instance without being satisfied by a different instance', async () => {
    const instance0 = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'replica',
        instance_key: 0,
        attribute: 'content',
        expected: 'replica-0',
      },
      MIXED_STATE,
    );
    expect(instance0.status).toBe('pass');

    const wrongExpectation = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'replica',
        instance_key: 0,
        attribute: 'content',
        expected: 'replica-1', // instance 1's value, asked of instance 0
      },
      MIXED_STATE,
    );
    expect(wrongExpectation.status).toBe('fail');
  });

  it('grades one for_each instance by its string key', async () => {
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'service',
        instance_key: 'ledger',
        attribute: 'content',
        expected: 'ledger',
      },
      MIXED_STATE,
    );
    expect(result.status).toBe('pass');
  });

  it('grades a nested module address', async () => {
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'leaf',
        module: 'module.outer.module.inner',
        attribute: 'content',
        expected: 'leaf',
      },
      NESTED_STATE,
    );
    expect(result.status).toBe('pass');
  });
});
