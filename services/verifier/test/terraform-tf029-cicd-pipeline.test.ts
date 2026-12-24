/**
 * TF-029 (Terraform in a CI/CD Pipeline) — TF-EXPANSION-005, Priority 1.
 *
 * Genuine fixture: `ci/pipeline.sh` was actually run (`sh ci/pipeline.sh`)
 * against this lab's own reference configuration — real `fmt -check`,
 * `init`, `validate`, `plan -out`, `show -json`, all exit 0. The plan.json
 * below is trimmed from that real run.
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
  const lab = (await realCatalog()).get('TF-029');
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

const REFERENCE_PIPELINE = `#!/bin/sh
set -eu
cd terraform
terraform fmt -check -recursive
terraform init -input=false
terraform validate
terraform plan -input=false -out=plan.tfplan
terraform show -json plan.tfplan > plan.json
`;

const REFERENCE_PLAN_JSON = JSON.stringify({
  format_version: '1.2',
  resource_changes: [{ address: 'local_file.release_manifest', change: { actions: ['create'] } }],
  planned_values: {
    root_module: {
      resources: [{ address: 'local_file.release_manifest', values: { filename: 'release-manifest.json' } }],
    },
  },
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'ci/pipeline.sh': REFERENCE_PIPELINE,
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/plan.json': REFERENCE_PLAN_JSON,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-029 — reference pipeline, genuinely run', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(10);
  });
});

describe('TF-029 — written but never run', () => {
  it('fails the execution checks even with a perfect script on disk', async () => {
    const w: World = { files: { 'ci/pipeline.sh': REFERENCE_PIPELINE } };
    expect(await statusOf('The script runs terraform fmt as a check, never as a formatter', w)).toBe('pass');
    expect(await statusOf("The script's own init step actually ran, for real", w)).toBe('fail');
    expect(await statusOf('Running the script produced a genuine plan artifact', w)).toBe('fail');
  });
});

describe('TF-029 — missing pipeline steps', () => {
  it('fails when the script never saves the plan to a named file', async () => {
    const noSave = REFERENCE_PIPELINE.replace('-out=plan.tfplan', '');
    expect(await statusOf('The plan is saved to a named file, not only printed', world({ 'ci/pipeline.sh': noSave }))).toBe(
      'fail',
    );
  });

  it('fails when fmt is run without -check, i.e. as a silent formatter', async () => {
    const noCheck = REFERENCE_PIPELINE.replace('terraform fmt -check -recursive', 'terraform fmt -recursive');
    expect(
      await statusOf('The script runs terraform fmt as a check, never as a formatter', world({ 'ci/pipeline.sh': noCheck })),
    ).toBe('fail');
  });
});

describe('TF-029 — filename-only submission', () => {
  it('fails every check with an empty script and no execution', async () => {
    const empty: World = { files: { 'ci/pipeline.sh': '' } };
    expect(await statusOf('The script exports the saved plan as a pipeline artifact', empty)).toBe('fail');
    expect(await statusOf('Running the script produced a genuine plan artifact', empty)).toBe('fail');
  });
});
