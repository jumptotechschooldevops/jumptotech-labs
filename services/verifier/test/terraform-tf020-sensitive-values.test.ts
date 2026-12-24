/**
 * TF-020 (Sensitive Variables and Outputs) — TF-EXPANSION-004.
 *
 * Genuine fixture: produced by a real
 * `terraform apply -var="database_password=training-fixture-not-real"`
 * (CLI 1.14.6) against this lab's own reference solution — confirmed, by
 * reading the actual CLI apply output, that `database_password_output`
 * printed as `<sensitive>` while `service_name_output` printed normally,
 * and that the real plaintext training value is nonetheless present in
 * `terraform.tfstate` (the lesson this lab teaches). This test file never
 * reads or asserts that value anywhere — only the `sensitive` flag.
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
  const lab = (await realCatalog()).get('TF-020');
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
variable "service_name" {
  type    = string
  default = "ledger-api"
}
variable "database_password" {
  type      = string
  sensitive = true
}
resource "local_file" "service_manifest" {
  filename = "service-manifest.json"
  content  = jsonencode({ service = var.service_name })
}
output "service_name_output" {
  value = var.service_name
}
output "database_password_output" {
  value     = var.database_password
  sensitive = true
}
`;

/** Shape of the genuine state (the training value's bytes are never asserted on). */
const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 1,
  lineage: 'x',
  outputs: {
    service_name_output: { value: 'ledger-api', type: 'string' },
    database_password_output: { value: 'training-fixture-not-real', type: 'string', sensitive: true },
  },
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'service_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"service":"ledger-api"}', filename: 'service-manifest.json' } }],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/service-manifest.json': '{"service":"ledger-api"}',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-020 — reference solution', () => {
  it('passes every check against the genuine applied state', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(9);
  });

  it('never prints the secret value anywhere in check details', async () => {
    const SECRET = 'training-fixture-not-real';
    const checks = await checksFor(world());
    for (const c of checks) {
      expect(c.detail ?? '', c.label).not.toContain(SECRET);
    }
  });
});

describe('TF-020 — missing sensitive declarations fail', () => {
  it('fails when database_password is not declared sensitive', async () => {
    const notSensitiveMain = REFERENCE_MAIN.replace('  sensitive = true\n}', '}');
    // Removes the *first* occurrence (the variable's), leaving the output's intact.
    const firstOnly = REFERENCE_MAIN.replace('variable "database_password" {\n  type      = string\n  sensitive = true\n}', 'variable "database_password" {\n  type      = string\n}');
    expect(
      await statusOf('The database_password variable is declared sensitive', world({ 'terraform/main.tf': firstOnly })),
    ).toBe('fail');
  });

  it('fails when the output is not marked sensitive, even though the variable is', async () => {
    const outputNotSensitive = REFERENCE_MAIN.replace(
      'output "database_password_output" {\n  value     = var.database_password\n  sensitive = true\n}',
      'output "database_password_output" {\n  value = var.database_password\n}',
    );
    const stateWithUnmarkedOutput = JSON.parse(REFERENCE_STATE);
    delete stateWithUnmarkedOutput.outputs.database_password_output.sensitive;
    expect(
      await statusOf(
        'The database_password_output is marked sensitive',
        world({ 'terraform/main.tf': outputNotSensitive, 'terraform/terraform.tfstate': JSON.stringify(stateWithUnmarkedOutput) }),
      ),
    ).toBe('fail');
  });

  it('fails when database_password declares a default (it must be supplied at apply time)', async () => {
    const withDefault = REFERENCE_MAIN.replace(
      'variable "database_password" {\n  type      = string\n  sensitive = true\n}',
      'variable "database_password" {\n  type      = string\n  sensitive = true\n  default   = "not-fictional-enough"\n}',
    );
    expect(
      await statusOf(
        'The database_password variable has no default — it must be supplied at apply time',
        world({ 'terraform/main.tf': withDefault }),
      ),
    ).toBe('fail');
  });
});

describe('TF-020 — incorrect / filename-only submissions', () => {
  it('fails when the service manifest content is wrong', async () => {
    const wrongState = JSON.parse(REFERENCE_STATE);
    wrongState.resources[0].instances[0].attributes.content = '{"service":"wrong-service"}';
    expect(
      await statusOf('The service manifest records the correct service name', world({ 'terraform/terraform.tfstate': JSON.stringify(wrongState) })),
    ).toBe('fail');
  });

  it('filename-only submission fails every state- and config-based check', async () => {
    const filenameOnly: World = { files: { 'terraform/service-manifest.json': '{"service":"ledger-api"}' } };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('The database_password variable is declared sensitive', filenameOnly)).toBe('fail');
    expect(await statusOf('The database_password_output is marked sensitive', filenameOnly)).toBe('fail');
    expect(await statusOf('service-manifest.json was created', filenameOnly)).toBe('pass');
  });
});
