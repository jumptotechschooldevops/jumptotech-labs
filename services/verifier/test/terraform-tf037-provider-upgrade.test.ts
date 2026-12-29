/**
 * TF-037 (Incident: Provider Upgrade Breaks Plan) — TF-EXPANSION-006.
 *
 * Genuine fixture: `terraform init` against the starter `versions.tf`
 * (`random ~> 4.0`) genuinely fails offline — "no available releases
 * match the given constraints ~> 4.0" — confirmed by hand on the real
 * CLI before this lab shipped. The fixed constraint (`~> 3.9.0`) applies
 * cleanly against this lab's own reference solution.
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
  const lab = (await realCatalog()).get('TF-037');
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

const INIT_DIRS = ['terraform', 'terraform/.terraform'];

const FIXED_VERSIONS = `
terraform {
  required_version = ">= 1.5.0"
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.9.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9.0"
    }
  }
}
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'random_pet',
      name: 'release_tag',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { id: 'honest-marlin' } }],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'release_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        {
          schema_version: 0,
          attributes: { content: '{"release_tag":"honest-marlin","service":"nexamarket-checkout"}', filename: 'release-manifest.json' },
          dependencies: ['random_pet.release_tag'],
        },
      ],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/versions.tf': FIXED_VERSIONS,
      'terraform/main.tf': 'resource "random_pet" "release_tag" {}\nresource "local_file" "release_manifest" { content = random_pet.release_tag.id }\n',
      'terraform/terraform.tfstate': REFERENCE_STATE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-037 — reference fix, genuinely resolvable constraint', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(7);
  });
});

describe('TF-037 — unresolved constraint still blocks init', () => {
  it('fails terraform_initialized while .terraform/ never got created', async () => {
    const w: World = { files: { 'terraform/versions.tf': '', 'terraform/main.tf': '' } };
    expect(await statusOf('Terraform is initialised — the version constraint was fixed and genuinely resolves', w)).toBe(
      'fail',
    );
  });
});

describe('TF-037 — wrong-shaped fixes rejected', () => {
  it('fails when the student deletes the random requirement outright', async () => {
    const noRandom = FIXED_VERSIONS.replace(/random = \{[\s\S]*?\}\n/, '');
    expect(await statusOf('The random provider requirement is still declared', world({ 'terraform/versions.tf': noRandom }))).toBe(
      'fail',
    );
  });

  it('fails when the student replaces the random constraint with a wildcard instead of a real pessimistic pin', async () => {
    const wildcard = FIXED_VERSIONS.replace('"~> 3.9.0"', '">= 0.0.0"');
    expect(
      await statusOf(
        "The random provider's own constraint is a genuine, resolvable pessimistic pin",
        world({ 'terraform/versions.tf': wildcard }),
      ),
    ).toBe('fail');
  });
});

describe('TF-037 — filename-only submission', () => {
  it('fails every check with nothing run', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised — the version constraint was fixed and genuinely resolves', empty)).toBe(
      'fail',
    );
    expect(await statusOf('The release tag resource was applied', empty)).toBe('fail');
  });
});
