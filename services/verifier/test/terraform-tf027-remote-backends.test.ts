/**
 * TF-027 (Remote Backends and State Sharing) — TF-EXPANSION-005, Priority 3.
 *
 * This lab never initializes a backend — no remote storage is reachable
 * from this offline sandbox. Every check is a static read of a written
 * analysis file and a syntactically correct, never-initialized S3 backend
 * block, the same pattern TF-031 already uses for the equally-blocked HCP
 * Terraform domain.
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
  const lab = (await realCatalog()).get('TF-027');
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

const REFERENCE_ANALYSIS = `# Analysis

## Why local state breaks down
Two operators each running apply from their own machine have no way to
see each other's in-flight changes - each one believes its own local
state file is the only truth, and the second apply to finish silently
overwrites whatever the first one recorded.

## What locking actually prevents
A lock stops a second apply from starting at all while the first is still
running, rather than merely warning about it afterward - without it, two
concurrent applies can both succeed, each against a stale copy of state,
and corrupt the real recorded resources.

## Migrating state safely
Add the backend block, run terraform init, and Terraform explicitly asks
whether to copy the existing local state into the new backend before it
does anything - it never migrates state silently behind your back.

## One real misconfiguration risk
Two separate environments accidentally configured with the same state
key in the same bucket would each overwrite the other's state on every
apply, causing Terraform to believe it manages resources that belong to
a completely different environment.
`;

const REFERENCE_BACKEND_BLOCK = `# Example only - never initialized in this sandbox.
terraform {
  backend "s3" {
    bucket         = "platform-team-tfstate"
    key            = "network/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "platform-team-tf-locks"
  }
}
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'ANALYSIS.md': REFERENCE_ANALYSIS,
      'terraform/backend-block-example.tf': REFERENCE_BACKEND_BLOCK,
      ...overrides,
    },
  };
}

describe('TF-027 — reference analysis and backend block', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(11);
  });
});

describe('TF-027 — incomplete analysis', () => {
  it('fails when a required section heading is missing', async () => {
    const missingSection = REFERENCE_ANALYSIS.replace('## What locking actually prevents', '## Something else');
    expect(
      await statusOf('The analysis addresses what state locking concretely prevents', world({ 'ANALYSIS.md': missingSection })),
    ).toBe('fail');
  });

  it('fails placeholder text', async () => {
    const placeholder =
      'Lorem ipsum dolor sit amet. ## Why local state breaks down ## What locking actually prevents ## Migrating state safely ## One real misconfiguration risk';
    expect(
      await statusOf('The analysis is genuinely written, not placeholder text', world({ 'ANALYSIS.md': placeholder })),
    ).toBe('fail');
  });
});

describe('TF-027 — incorrect backend block arguments', () => {
  it('fails when the bucket name is wrong', async () => {
    const wrongBucket = REFERENCE_BACKEND_BLOCK.replace('platform-team-tfstate', 'wrong-bucket');
    expect(
      await statusOf('The bucket argument is set correctly', world({ 'terraform/backend-block-example.tf': wrongBucket })),
    ).toBe('fail');
  });

  it('fails when there is no dynamodb_table for locking', async () => {
    const noLockTable = `terraform {\n  backend "s3" {\n    bucket = "platform-team-tfstate"\n    key    = "network/terraform.tfstate"\n    region = "us-east-1"\n  }\n}\n`;
    expect(
      await statusOf(
        'The dynamodb_table argument for locking is set correctly',
        world({ 'terraform/backend-block-example.tf': noLockTable }),
      ),
    ).toBe('fail');
  });
});

describe('TF-027 — filename-only submission', () => {
  it('fails every check with nothing written', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('The written analysis exists at the lab root', empty)).toBe('fail');
    expect(await statusOf('The backend block example file exists', empty)).toBe('fail');
  });
});
