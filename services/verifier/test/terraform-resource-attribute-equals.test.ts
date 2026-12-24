/**
 * `terraform_resource_attribute_equals` — TF-EXPANSION-002, Phase 1.
 *
 * Closes the gap `docs/terraform-expansion/03-gap-analysis.md` §3 and §5
 * identified: neither `terraform_resource_exists` (presence only) nor
 * `terraform_output_equals` (outputs only) could grade a resource's own
 * computed attribute. See `docs/terraform-expansion/06-verifier-upgrade.md`
 * for the full design and its explicit limits.
 *
 * State shapes below follow the real Terraform state JSON shape (the same
 * one captured from a genuine `terraform import` + `apply` in
 * `terraform-tf009-import-recovery.test.ts`), including `module`,
 * `index_key`, and `sensitive_attributes` exactly as the CLI writes them.
 */
import { describe, expect, it } from 'vitest';
import { verifyRequirement } from '../src/registry.js';
import { SandboxReader } from '../src/sandbox-reader.js';
import { FakeSandbox } from './sandbox-fake.js';

const DIR = 'terraform';
const STATE = 'terraform/terraform.tfstate';

function state(resources: unknown[], outputs: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    serial: 1,
    lineage: 'b9f8fa15-d8a7-2ecb-8a4b-ba5ba5b76722',
    outputs,
    resources,
  });
}

const randomInteger = (overrides: Record<string, unknown> = {}): unknown => ({
  mode: 'managed',
  type: 'random_integer',
  name: 'service_port',
  provider: 'provider["registry.terraform.io/hashicorp/random"]',
  instances: [{ schema_version: 0, attributes: { min: 8000, max: 9000, result: 8443, id: '8443' } }],
  ...overrides,
});

async function run(requirement: Parameters<typeof verifyRequirement>[0], files: Record<string, string>) {
  const wrapped = Object.fromEntries(
    Object.entries(files).map(([path, content]) => [path, { type: 'file' as const, mode: '644', content }]),
  );
  const reader = new SandboxReader(new FakeSandbox({ files: wrapped as never }));
  return verifyRequirement(requirement, reader);
}

const baseReq = {
  type: 'terraform_resource_attribute_equals' as const,
  dir: DIR,
  resource_type: 'random_integer',
  name: 'service_port',
};

describe('terraform_resource_attribute_equals — positive', () => {
  it('passes when a number attribute matches a number expected value', async () => {
    const result = await run(
      { ...baseReq, attribute: 'min', expected: 8000 },
      { [STATE]: state([randomInteger()]) },
    );
    expect(result.status).toBe('pass');
  });

  it('passes for result == 8443', async () => {
    const result = await run(
      { ...baseReq, attribute: 'result', expected: 8443 },
      { [STATE]: state([randomInteger()]) },
    );
    expect(result.status).toBe('pass');
  });

  it('passes when expected is given as a numeric string, matching the canonical rendering', async () => {
    const result = await run(
      { ...baseReq, attribute: 'max', expected: '9000' },
      { [STATE]: state([randomInteger()]) },
    );
    expect(result.status).toBe('pass');
  });

  it('passes a string attribute equality (local_file content)', async () => {
    const localFile = {
      mode: 'managed',
      type: 'local_file',
      name: 'port_record',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '8443', filename: 'port-record.txt' } }],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'port_record',
        attribute: 'content',
        expected: '8443',
      },
      { [STATE]: state([localFile]) },
    );
    expect(result.status).toBe('pass');
  });

  it('passes a boolean attribute equality', async () => {
    const nullResource = {
      mode: 'managed',
      type: 'local_file',
      name: 'flag_file',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { directory_permission: '0777', file_permission: '0777', sensitive_content: null, source: null } }],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'flag_file',
        attribute: 'source',
        expected: false,
      },
      { [STATE]: state([nullResource]) },
    );
    // `source` is `null`, not boolean `false` — confirms a boolean `expected`
    // requires an actual boolean, not just a falsy value.
    expect(result.status).toBe('fail');
  });

  it('module-scoped: matches a resource inside the named module, and only that one', async () => {
    const ledger = {
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      module: 'module.ledger',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"app":"ledger"}' } }],
    };
    const accounts = {
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      module: 'module.accounts',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"app":"accounts"}' } }],
    };
    const files = { [STATE]: state([ledger, accounts]) };

    const ledgerResult = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'app_manifest',
        module: 'module.ledger',
        attribute: 'content',
        expected: '{"app":"ledger"}',
      },
      files,
    );
    expect(ledgerResult.status).toBe('pass');

    // Same attribute value, wrong module named — must not pass.
    const wrongModule = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'app_manifest',
        module: 'module.accounts',
        attribute: 'content',
        expected: '{"app":"ledger"}',
      },
      files,
    );
    expect(wrongModule.status).toBe('fail');
  });

  it('instance_key selects the right count instance', async () => {
    const replicas = {
      mode: 'managed',
      type: 'local_file',
      name: 'replica',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { schema_version: 0, index_key: 0, attributes: { content: 'replica-0' } },
        { schema_version: 0, index_key: 1, attributes: { content: 'replica-1' } },
      ],
    };
    const files = { [STATE]: state([replicas]) };

    const first = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'replica',
        instance_key: 0,
        attribute: 'content',
        expected: 'replica-0',
      },
      files,
    );
    expect(first.status).toBe('pass');

    const second = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'replica',
        instance_key: 1,
        attribute: 'content',
        expected: 'replica-1',
      },
      files,
    );
    expect(second.status).toBe('pass');
  });

  it('instance_key as a string matches a numeric count index too', async () => {
    const replicas = {
      mode: 'managed',
      type: 'local_file',
      name: 'replica',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, index_key: 0, attributes: { content: 'replica-0' } }],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'replica',
        instance_key: '0',
        attribute: 'content',
        expected: 'replica-0',
      },
      { [STATE]: state([replicas]) },
    );
    expect(result.status).toBe('pass');
  });

  it('for_each instance_key matches by string key', async () => {
    const services = {
      mode: 'managed',
      type: 'local_file',
      name: 'service',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { schema_version: 0, index_key: 'ledger', attributes: { content: 'ledger-config' } },
        { schema_version: 0, index_key: 'auth', attributes: { content: 'auth-config' } },
      ],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'service',
        instance_key: 'auth',
        attribute: 'content',
        expected: 'auth-config',
      },
      { [STATE]: state([services]) },
    );
    expect(result.status).toBe('pass');
  });

  it('a single-instance resource needs no instance_key', async () => {
    const result = await run(
      { ...baseReq, attribute: 'result', expected: 8443 },
      { [STATE]: state([randomInteger()]) },
    );
    expect(result.status).toBe('pass');
  });
});

describe('terraform_resource_attribute_equals — negative', () => {
  it('fails on an incorrect minimum', async () => {
    const result = await run(
      { ...baseReq, attribute: 'min', expected: 8000 },
      { [STATE]: state([randomInteger({ instances: [{ schema_version: 0, attributes: { min: 8440, max: 8450, result: 8443 } }] })]) },
    );
    expect(result.status).toBe('fail');
  });

  it('fails on an incorrect maximum', async () => {
    const result = await run(
      { ...baseReq, attribute: 'max', expected: 9000 },
      { [STATE]: state([randomInteger({ instances: [{ schema_version: 0, attributes: { min: 8440, max: 8450, result: 8443 } }] })]) },
    );
    expect(result.status).toBe('fail');
  });

  it('fails on an incorrect result (regenerated, not imported)', async () => {
    const result = await run(
      { ...baseReq, attribute: 'result', expected: 8443 },
      { [STATE]: state([randomInteger({ instances: [{ schema_version: 0, attributes: { min: 8000, max: 9000, result: 8071 } }] })]) },
    );
    expect(result.status).toBe('fail');
  });

  it('fails when the resource does not exist in state, and does not leak into a false pass', async () => {
    const result = await run(
      { ...baseReq, attribute: 'result', expected: 8443 },
      { [STATE]: state([]) },
    );
    expect(result.status).toBe('fail');
    expect(result.detail).not.toContain('8443');
  });

  it('fails when the resource is declared but has no instance (apply never ran)', async () => {
    const result = await run(
      { ...baseReq, attribute: 'result', expected: 8443 },
      { [STATE]: state([randomInteger({ instances: [] })]) },
    );
    expect(result.status).toBe('fail');
  });

  it('fails cleanly with no readable state at all (nothing applied yet)', async () => {
    const result = await run({ ...baseReq, attribute: 'result', expected: 8443 }, {});
    expect(result.status).toBe('fail');
    expect(result.detail).toMatch(/nothing has been applied/);
  });

  it('fails with malformed / unparseable state, rather than throwing', async () => {
    const result = await run(
      { ...baseReq, attribute: 'result', expected: 8443 },
      { [STATE]: '{ not valid json' },
    );
    expect(result.status).toBe('fail');
  });

  it('fails when the attribute is not present on the instance', async () => {
    const result = await run(
      { ...baseReq, attribute: 'nonexistent_attribute', expected: 'anything' },
      { [STATE]: state([randomInteger()]) },
    );
    expect(result.status).toBe('fail');
    expect(result.detail).not.toMatch(/8443|8000|9000/);
  });

  it('a root-scoped requirement never matches a module-scoped resource of the same type and name', async () => {
    const insideModule = {
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      module: 'module.ledger',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"app":"ledger"}' } }],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'app_manifest',
        // no `module` — root-scoped
        attribute: 'content',
        expected: '{"app":"ledger"}',
      },
      { [STATE]: state([insideModule]) },
    );
    expect(result.status).toBe('fail');
  });

  it('fails as ambiguous when count/for_each produced multiple instances and no instance_key was given', async () => {
    const replicas = {
      mode: 'managed',
      type: 'local_file',
      name: 'replica',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        { schema_version: 0, index_key: 0, attributes: { content: 'replica-0' } },
        { schema_version: 0, index_key: 1, attributes: { content: 'replica-1' } },
      ],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'replica',
        // no instance_key — ambiguous across two instances
        attribute: 'content',
        expected: 'replica-0',
      },
      { [STATE]: state([replicas]) },
    );
    expect(result.status).toBe('fail');
    expect(result.detail).toMatch(/instance_key/);
  });

  it('fails when instance_key names an instance that does not exist', async () => {
    const replicas = {
      mode: 'managed',
      type: 'local_file',
      name: 'replica',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, index_key: 0, attributes: { content: 'replica-0' } }],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'replica',
        instance_key: 5,
        attribute: 'content',
        expected: 'replica-0',
      },
      { [STATE]: state([replicas]) },
    );
    expect(result.status).toBe('fail');
  });

  it('a numeric expected value does not match a string attribute of the same digits', async () => {
    const localFile = {
      mode: 'managed',
      type: 'local_file',
      name: 'port_record',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '8443' } }],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'port_record',
        attribute: 'content',
        expected: 8443, // number, but the attribute is a string
      },
      { [STATE]: state([localFile]) },
    );
    expect(result.status).toBe('fail');
  });

  it('never prints the expected or actual value in a failure detail', async () => {
    const SECRET = 'do-not-leak-this-literal';
    const localFile = {
      mode: 'managed',
      type: 'local_file',
      name: 'port_record',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: 'something-else' } }],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'port_record',
        attribute: 'content',
        expected: SECRET,
      },
      { [STATE]: state([localFile]) },
    );
    expect(result.status).toBe('fail');
    expect(result.detail ?? '').not.toContain(SECRET);
    expect(result.detail ?? '').not.toContain('something-else');
  });

  it('does not print the value of an attribute Terraform itself marked sensitive', async () => {
    const withSensitive = {
      mode: 'managed',
      type: 'local_file',
      name: 'secret_file',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        {
          schema_version: 0,
          attributes: { sensitive_content: 'super-secret-value', content: 'placeholder' },
          sensitive_attributes: [[{ type: 'get_attr', value: 'sensitive_content' }]],
        },
      ],
    };
    const result = await run(
      {
        type: 'terraform_resource_attribute_equals',
        dir: DIR,
        resource_type: 'local_file',
        name: 'secret_file',
        attribute: 'sensitive_content',
        expected: 'something-not-the-real-value',
      },
      { [STATE]: state([withSensitive]) },
    );
    expect(result.status).toBe('fail');
    expect(result.detail ?? '').not.toContain('super-secret-value');
    expect(result.detail ?? '').toMatch(/sensitive/i);
  });
});
