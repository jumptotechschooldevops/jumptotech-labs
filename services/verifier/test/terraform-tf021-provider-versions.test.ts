/**
 * TF-021 (Provider and Terraform Version Constraints) — TF-EXPANSION-004.
 *
 * Exercises the two new config-based checks
 * (`terraform_required_version_declared`, `terraform_provider_requirement`)
 * against a genuine fixture: produced by a real `terraform init && apply`
 * (CLI 1.14.6) with exactly the pessimistic constraints this sandbox's
 * offline mirror supports. The "incompatible constraint" exercise itself
 * (requesting `hashicorp/local` 3.0.0 and watching `terraform init`
 * genuinely fail offline) was confirmed separately against the real CLI —
 * see docs/terraform-expansion/17-task004-lab-designs.md — and is not
 * re-simulated here, since that is the sandbox's own real behaviour, not
 * something this platform's verifier grades directly.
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
  const lab = (await realCatalog()).get('TF-021');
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

const REFERENCE_VERSIONS = `
terraform {
  required_version = ">= 1.5.0"
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.9"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
    }
  }
}
`;

const MAIN_TF = `
resource "local_file" "deployment_manifest" {
  filename = "deployment-manifest.txt"
  content  = "managed by terraform\\n"
}
resource "random_pet" "release_tag" {
  length = 2
}
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 1,
  lineage: 'x',
  outputs: {},
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'deployment_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: 'managed by terraform\n', filename: 'deployment-manifest.txt' } }],
    },
    {
      mode: 'managed',
      type: 'random_pet',
      name: 'release_tag',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { id: 'advanced-caiman', length: 2 } }],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': MAIN_TF,
      'terraform/versions.tf': REFERENCE_VERSIONS,
      'terraform/deployment-manifest.txt': 'managed by terraform\n',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-021 — reference solution', () => {
  it('passes every check against the genuine applied state', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(7);
  });
});

describe('TF-021 — relevant keywords in comments do not pass', () => {
  it('a commented-out required_version does not satisfy the check', async () => {
    const commentedOut = REFERENCE_VERSIONS.replace('required_version = ">= 1.5.0"', '# required_version = ">= 1.5.0"');
    expect(
      await statusOf('required_version constrains the Terraform CLI to at least 1.5.0', world({ 'terraform/versions.tf': commentedOut })),
    ).toBe('fail');
  });

  it('a provider mentioned only in a comment does not satisfy required_providers', async () => {
    const noRandomBlock = REFERENCE_VERSIONS.replace(
      /random = \{\s*source\s*=\s*"hashicorp\/random"\s*version\s*=\s*"~> 3\.9"\s*\}/,
      '// random = { source = "hashicorp/random", version = "~> 3.9" }',
    );
    expect(
      await statusOf(
        "required_providers pins random to a version compatible with this sandbox's mirror",
        world({ 'terraform/versions.tf': noRandomBlock }),
      ),
    ).toBe('fail');
  });
});

describe('TF-021 — incorrect / missing constraints', () => {
  it('fails when the provider version constraint does not match the mirror', async () => {
    const wrongVersion = REFERENCE_VERSIONS.replace('version = "~> 2.9"', 'version = "~> 1.0"');
    expect(
      await statusOf(
        "required_providers pins local to a version compatible with this sandbox's mirror",
        world({ 'terraform/versions.tf': wrongVersion }),
      ),
    ).toBe('fail');
  });

  it('fails when required_version is missing entirely', async () => {
    const noVersion = REFERENCE_VERSIONS.replace('required_version = ">= 1.5.0"\n', '');
    expect(
      await statusOf('required_version constrains the Terraform CLI to at least 1.5.0', world({ 'terraform/versions.tf': noVersion })),
    ).toBe('fail');
  });

  it('fails when the terraform block is missing entirely', async () => {
    const noBlock = world({ 'terraform/versions.tf': '# nothing here\n' });
    expect(await statusOf('required_version constrains the Terraform CLI to at least 1.5.0', noBlock)).toBe('fail');
    expect(await statusOf("required_providers pins local to a version compatible with this sandbox's mirror", noBlock)).toBe('fail');
  });

  it('filename-only submission fails every state-based check', async () => {
    const filenameOnly: World = { files: { 'terraform/deployment-manifest.txt': 'managed by terraform\n' } };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('The deployment manifest resource is applied', filenameOnly)).toBe('fail');
    expect(await statusOf('deployment-manifest.txt was created', filenameOnly)).toBe('pass');
  });
});
