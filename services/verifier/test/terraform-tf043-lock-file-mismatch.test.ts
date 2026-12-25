/**
 * TF-043 (Incident: Dependency Lock File Mismatch) — TF-EXPANSION-006.
 *
 * Confirmed by hand against the real sandbox image before this lab
 * shipped: a `.terraform.lock.hcl` with a fabricated, non-matching `h1:`
 * hash genuinely fails `terraform init` with "doesn't match any of the
 * checksums previously recorded in the dependency lock file". The
 * documented fix — deleting the stale lock file and letting
 * `terraform init` regenerate it — produces a lock file with a fresh,
 * genuinely re-verified hash and no trace of the old, wrong one.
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
  const lab = (await realCatalog()).get('TF-043');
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

const STALE_LOCK = `# This file is maintained automatically by "terraform init".
provider "registry.terraform.io/hashicorp/random" {
  version     = "3.9.1"
  constraints = "3.9.1"
  hashes = [
    "h1:WRONGHASHFROMADIFFERENTMACHINEORPLATFORM1234=",
  ]
}
`;

const REGENERATED_LOCK = `# This file is maintained automatically by "terraform init".
provider "registry.terraform.io/hashicorp/random" {
  version     = "3.9.1"
  constraints = "3.9.1"
  hashes = [
    "h1:genuinelyRecomputedAgainstTheRealMirroredPackage=",
  ]
}
`;

const STATE_WITH_RELEASE_TAG = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'random_pet',
      name: 'release_tag',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { id: 'proud-mutt', length: 2 } }],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': REGENERATED_LOCK,
      'terraform/terraform.tfstate': STATE_WITH_RELEASE_TAG,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-043 — reference recovery, lock file regenerated and applied', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(3);
  });
});

describe('TF-043 — incident never actually fixed', () => {
  it('fails when the stale, non-matching checksum is still present', async () => {
    const w = world({ 'terraform/.terraform.lock.hcl': STALE_LOCK });
    expect(
      await statusOf('The stale, non-matching checksum is gone - the lock file was genuinely regenerated, not hand-edited to add an exception', w),
    ).toBe('fail');
  });
});

describe('TF-043 — never initialised', () => {
  it('fails init and resource checks with nothing done', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised — the lock file was regenerated and genuinely matches the real provider package', empty)).toBe('fail');
    expect(await statusOf('The release tag resource was applied, confirming the provider genuinely works after the fix', empty)).toBe('fail');
  });
});

describe('TF-043 — lock file regenerated but never applied', () => {
  it('fails only the resource check', async () => {
    const w = world({ 'terraform/terraform.tfstate': undefined as unknown as string });
    delete w.files['terraform/terraform.tfstate'];
    expect(await statusOf('Terraform is initialised — the lock file was regenerated and genuinely matches the real provider package', w)).toBe('pass');
    expect(await statusOf('The release tag resource was applied, confirming the provider genuinely works after the fix', w)).toBe('fail');
  });
});
