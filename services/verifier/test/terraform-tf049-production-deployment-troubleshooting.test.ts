/**
 * TF-049 (Interview Challenge: Production Deployment Troubleshooting) — TF-EXPANSION-007.
 *
 * Genuine fixture: confirmed by hand, against the real sandbox image,
 * that `terraform apply <stale-plan-file>` applies silently with no
 * error after the configuration changed underneath it — and that
 * discarding the stale plan and replanning against the current
 * configuration produces the correct, current result.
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
  const lab = (await realCatalog()).get('TF-049');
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

function stateWith(version: string, replicas: number) {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'deployment_manifest',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: [{ schema_version: 0, attributes: { filename: 'deployment-manifest.json', content: `{"replicas":${replicas},"version":"${version}"}` } }],
      },
    ],
  });
}

const CURRENT_STATE = stateWith('2.0.0', 5);
const STALE_STATE = stateWith('1.0.0', 2);

const REVIEW_NOTE = `# Deployment Review

## Why the saved plan was no longer safe to apply
The configuration changed to version 2.0.0 after deploy.tfplan was saved
against the old version 1.0.0 - applying the stale plan would silently
deploy the old values with no error.

## What I did instead
Discarded the stale deploy.tfplan, ran terraform plan again against the
current main.tf, and applied that fresh plan instead.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/terraform.tfstate': CURRENT_STATE,
      'DEPLOYMENT-REVIEW.md': REVIEW_NOTE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-049 — reference recovery, current configuration genuinely applied', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(5);
  });
});

describe('TF-049 — stale plan applied blindly, exactly the incident', () => {
  it('fails the real-manifest-matches-current-config check', async () => {
    const w = world({ 'terraform/terraform.tfstate': STALE_STATE });
    expect(await statusOf('The real applied manifest matches the current configuration, not the stale saved plan', w)).toBe('fail');
  });
});

describe('TF-049 — review never written', () => {
  it('fails every review-content check', async () => {
    const w = world();
    delete w.files['DEPLOYMENT-REVIEW.md'];
    expect(await statusOf('The deployment review exists at the lab root', w)).toBe('fail');
    expect(await statusOf('The review uses the specific, correct vocabulary for the failure mode', w)).toBe('fail');
  });
});

describe('TF-049 — vague review missing the specific failure-mode vocabulary', () => {
  it('fails the stale-vocabulary check even with both headings present', async () => {
    const vague = `# Deployment Review

## Why the saved plan was no longer safe to apply
Things had changed since we saved it.

## What I did instead
Deployed the right thing.
`;
    const w = world({ 'DEPLOYMENT-REVIEW.md': vague });
    expect(await statusOf('The review uses the specific, correct vocabulary for the failure mode', w)).toBe('fail');
  });
});

describe('TF-049 — filename-only submission', () => {
  it('fails every check with nothing done', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The deployment review exists at the lab root', empty)).toBe('fail');
  });
});
