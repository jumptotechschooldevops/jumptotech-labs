/**
 * TF-048 (Interview Challenge: Reusable Multi-Environment Modules) — TF-EXPANSION-007.
 *
 * Genuine fixture: confirmed by hand, against a real `terraform apply`,
 * that one module called three times (dev/staging/production) with
 * different inputs produces three independently correct manifests, and
 * that jsonencode's alphabetical key order renders
 * `{"environment":"dev","replicas":1}` exactly.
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
  const lab = (await realCatalog()).get('TF-048');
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

const INIT_DIRS = ['terraform', 'terraform/.terraform', 'terraform/modules', 'terraform/modules/service'];

const REFERENCE_MAIN = `
module "dev" {
  source      = "./modules/service"
  environment = "dev"
  replicas    = 1
}
module "staging" {
  source      = "./modules/service"
  environment = "staging"
  replicas    = 2
}
module "production" {
  source      = "./modules/service"
  environment = "production"
  replicas    = 4
}
`;

const REFERENCE_MODULE = `
variable "environment" {
  type = string
}
variable "replicas" {
  type = number
}

resource "local_file" "manifest" {
  filename = "manifest-\${var.environment}.json"
  content  = jsonencode({ environment = var.environment, replicas = var.replicas })
}
`;

const HARDCODED_MODULE = `
variable "environment" {
  type = string
}
variable "replicas" {
  type = number
}

resource "local_file" "manifest" {
  filename = "manifest-\${var.environment}.json"
  content  = var.environment == "production" ? jsonencode({ environment = "production", replicas = 4 }) : jsonencode({ environment = var.environment, replicas = var.replicas })
}
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      module: 'module.dev',
      mode: 'managed',
      type: 'local_file',
      name: 'manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { filename: 'manifest-dev.json', content: '{"environment":"dev","replicas":1}' } }],
    },
    {
      module: 'module.staging',
      mode: 'managed',
      type: 'local_file',
      name: 'manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { filename: 'manifest-staging.json', content: '{"environment":"staging","replicas":2}' } }],
    },
    {
      module: 'module.production',
      mode: 'managed',
      type: 'local_file',
      name: 'manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { filename: 'manifest-production.json', content: '{"environment":"production","replicas":4}' } }],
    },
  ],
});

const DECISIONS_NOTE = `# Decisions

One module under modules/service, called three times by name, keeps the
module itself free of any environment-specific value.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/modules/service/main.tf': REFERENCE_MODULE,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'DECISIONS.md': DECISIONS_NOTE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-048 — reference build, three correct per-environment manifests', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(10);
  });
});

describe('TF-048 — module never called for one environment', () => {
  it('fails that environment\'s module-input check', async () => {
    const w = world({ 'terraform/main.tf': REFERENCE_MAIN.replace('module "staging"', 'module "staging_renamed"') });
    expect(await statusOf('The staging call names its own environment', w)).toBe('fail');
  });
});

describe('TF-048 — module hardcodes an environment internally', () => {
  it('fails the no-hardcoding checks even if the output happens to be right', async () => {
    const w = world({ 'terraform/modules/service/main.tf': HARDCODED_MODULE });
    expect(await statusOf("The module's own code does not hardcode any environment name", w)).toBe('fail');
  });
});

describe('TF-048 — filename-only submission', () => {
  it('fails every check with nothing done', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The decision record exists at the lab root', empty)).toBe('fail');
  });
});
