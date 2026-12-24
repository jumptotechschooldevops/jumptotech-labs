/**
 * TF-007 (Building a Reusable Module) — implemented in TF-EXPANSION-003 on
 * top of the module-aware state addressing and `terraform_module_exists`/
 * `terraform_module_input` primitives TF-EXPANSION-002 shipped.
 *
 * Every fixture here is genuine: produced by an actual
 * `terraform init && terraform apply` (CLI 1.14.6) against this lab's own
 * reference solution, and against three real cheat/incomplete attempts run
 * the same way. See docs/terraform-expansion/11-tf007-modules-lab.md for
 * the full design and docs/terraform-expansion/14-three-labs-test-report.md
 * for the live-sandbox run.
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
  const lab = (await realCatalog()).get('TF-007');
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
module "ledger" {
  source           = "./modules/application"
  application_name = "ledger"
  application_port = 8080
}

module "accounts" {
  source           = "./modules/application"
  application_name = "accounts"
  application_port = 8081
  environment      = "staging"
}

output "ledger_manifest" {
  value = module.ledger.manifest_path
}

output "accounts_manifest" {
  value = module.accounts.manifest_path
}
`;

/** Genuine state from `terraform init && terraform apply` against the reference solution above (CLI 1.14.6). */
const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 3,
  lineage: '2feacec5-57d5-569d-01d5-e347df330bc5',
  outputs: {
    accounts_manifest: { value: 'accounts-staging.json', type: 'string' },
    ledger_manifest: { value: 'ledger-production.json', type: 'string' },
  },
  resources: [
    {
      module: 'module.accounts',
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        {
          schema_version: 0,
          attributes: {
            content: '{"app":"accounts","environment":"staging","port":8081}',
            filename: 'accounts-staging.json',
          },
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
        {
          schema_version: 0,
          attributes: {
            content: '{"app":"ledger","environment":"production","port":8080}',
            filename: 'ledger-production.json',
          },
        },
      ],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/ledger-production.json': '{"app":"ledger","environment":"production","port":8080}',
      'terraform/accounts-staging.json': '{"app":"accounts","environment":"staging","port":8081}',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-007 — reference solution', () => {
  it('passes every check against the genuine applied state', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(20);
  });
});

describe('TF-007 — root-level duplicate cannot substitute for a module call', () => {
  // Genuine state from a real apply of exactly this cheat: one root-level
  // local_file.app_manifest, with hand-typed outputs mimicking the module
  // results instead of deriving them.
  const CHEAT_STATE = JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    serial: 1,
    lineage: 'cheat-root',
    outputs: {
      accounts_manifest: { value: 'accounts-staging.json', type: 'string' },
      ledger_manifest: { value: 'ledger-production.json', type: 'string' },
    },
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'app_manifest',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [
          {
            schema_version: 0,
            attributes: {
              content: '{"app":"ledger","environment":"production","port":8080}',
              filename: 'ledger-production.json',
            },
          },
        ],
      },
    ],
  });
  const CHEAT_MAIN = `
resource "local_file" "app_manifest" {
  filename = "ledger-production.json"
  content  = jsonencode({ app = "ledger", environment = "production", port = 8080 })
}

output "ledger_manifest" {
  value = local_file.app_manifest.filename
}

output "accounts_manifest" {
  value = "accounts-staging.json"
}
`;
  const w = world({ 'terraform/main.tf': CHEAT_MAIN, 'terraform/terraform.tfstate': CHEAT_STATE });
  delete w.files['terraform/accounts-staging.json'];

  it('fails both module-existence checks — the configuration calls no modules at all', async () => {
    expect(await statusOf('The ledger service is onboarded from the reusable application module', w)).toBe('fail');
    expect(await statusOf('The accounts service is onboarded from the same reusable module', w)).toBe('fail');
  });

  it('fails both module-scoped resource checks even though a same-named root resource exists', async () => {
    expect(await statusOf("The ledger module's manifest resource was applied", w)).toBe('fail');
    expect(await statusOf("The accounts module's manifest resource was applied", w)).toBe('fail');
  });

  it('fails the output-reference checks — a typed-in value is not a reference to a module', async () => {
    expect(await statusOf('The ledger_manifest output is derived from the ledger module', w)).toBe('fail');
    expect(await statusOf('The accounts_manifest output is derived from the accounts module', w)).toBe('fail');
  });
});

describe('TF-007 — one module call cannot satisfy both requirements', () => {
  // Genuine state from a real apply with only `module "ledger"` declared.
  const LEDGER_ONLY_STATE = JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    serial: 1,
    lineage: 'ledger-only',
    outputs: { ledger_manifest: { value: 'ledger-production.json', type: 'string' } },
    resources: [
      {
        module: 'module.ledger',
        mode: 'managed',
        type: 'local_file',
        name: 'app_manifest',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [
          {
            schema_version: 0,
            attributes: {
              content: '{"app":"ledger","environment":"production","port":8080}',
              filename: 'ledger-production.json',
            },
          },
        ],
      },
    ],
  });
  const LEDGER_ONLY_MAIN = `
module "ledger" {
  source           = "./modules/application"
  application_name = "ledger"
  application_port = 8080
}

output "ledger_manifest" {
  value = module.ledger.manifest_path
}
`;
  const w = world({ 'terraform/main.tf': LEDGER_ONLY_MAIN, 'terraform/terraform.tfstate': LEDGER_ONLY_STATE });
  delete w.files['terraform/accounts-staging.json'];

  it('passes every ledger-scoped check', async () => {
    expect(await statusOf('The ledger service is onboarded from the reusable application module', w)).toBe('pass');
    expect(await statusOf("The ledger module's manifest resource was applied", w)).toBe('pass');
    expect(await statusOf('The ledger_manifest output is derived from the ledger module', w)).toBe('pass');
  });

  it('fails every accounts-scoped check — the ledger instance never satisfies a different module address', async () => {
    expect(await statusOf('The accounts service is onboarded from the same reusable module', w)).toBe('fail');
    expect(await statusOf("The accounts module's manifest resource was applied", w)).toBe('fail');
    expect(await statusOf('The accounts_manifest output is derived from the accounts module', w)).toBe('fail');
    expect(await statusOf('The accounts call names its application', w)).toBe('fail');
  });
});

describe('TF-007 — other incorrect / incomplete submissions', () => {
  it('fails when application-specific input values are wrong', async () => {
    const wrongPortMain = REFERENCE_MAIN.replace('application_port = 8080', 'application_port = 9090');
    expect(
      await statusOf('The ledger call sets its port', world({ 'terraform/main.tf': wrongPortMain })),
    ).toBe('fail');
  });

  it('filename-only submission fails every state- and config-based check', async () => {
    const filenameOnly: World = {
      files: {
        'terraform/ledger-production.json': '{"app":"ledger","environment":"production","port":8080}',
        'terraform/accounts-staging.json': '{"app":"accounts","environment":"staging","port":8081}',
      },
    };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('The ledger service is onboarded from the reusable application module', filenameOnly)).toBe(
      'fail',
    );
    expect(await statusOf("The ledger module's manifest resource was applied", filenameOnly)).toBe('fail');
    // The two checks this cheat *can* satisfy were never the discriminator.
    expect(await statusOf('ledger-production.json was created', filenameOnly)).toBe('pass');
  });

  it('fails when the applied content does not match the required value (wrong port baked in)', async () => {
    const wrongState = JSON.stringify({
      version: 4,
      terraform_version: '1.14.6',
      serial: 1,
      lineage: 'wrong-content',
      outputs: {
        ledger_manifest: { value: 'ledger-production.json', type: 'string' },
        accounts_manifest: { value: 'accounts-staging.json', type: 'string' },
      },
      resources: [
        {
          module: 'module.ledger',
          mode: 'managed',
          type: 'local_file',
          name: 'app_manifest',
          provider: 'provider["registry.terraform.io/hashicorp/local"]',
          instances: [
            {
              schema_version: 0,
              attributes: {
                content: '{"app":"ledger","environment":"production","port":9999}',
                filename: 'ledger-production.json',
              },
            },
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
              attributes: {
                content: '{"app":"accounts","environment":"staging","port":8081}',
                filename: 'accounts-staging.json',
              },
            },
          ],
        },
      ],
    });
    expect(
      await statusOf('The ledger manifest\'s content is correct', world({ 'terraform/terraform.tfstate': wrongState })),
    ).toBe('fail');
  });
});
