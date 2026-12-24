/**
 * TF-035 (Capstone: On-Call Incident) — TF-EXPANSION-005, Priority 3. The
 * final core-curriculum capstone.
 *
 * Genuine fixture: the full incident was run for real (CLI 1.14.6) — the
 * broken pipeline failed with "No configuration files" until `cd terraform`
 * was added; drift was created by hand-editing service-config.json and
 * reconciled by re-applying; the lock conflict was reproduced with two
 * `apply -replace=terraform_data.slow_deploy` processes 0.5s apart.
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
  const lab = (await realCatalog()).get('TF-035');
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

const FIXED_PIPELINE = `#!/bin/sh
set -eu
cd terraform
terraform init -input=false
terraform validate
terraform plan -out=plan.tfplan
terraform show -json plan.tfplan > plan.json
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'service_config',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"region":"us-east-1","replicas":3}', filename: 'service-config.json' } }],
    },
    {
      mode: 'managed',
      type: 'terraform_data',
      name: 'slow_deploy',
      provider: 'provider["terraform.io/builtin/terraform"]',
      instances: [{ schema_version: 0, attributes: { input: 'deploy-1' } }],
    },
  ],
});

const LOCK_ERROR = `
Error: Error acquiring the state lock

Error message: resource temporarily unavailable
Lock Info:
  ID:        6fcfe547-c7b1-16a7-3eed-cb9ce681ac90
  Path:      terraform.tfstate
  Operation: OperationTypeApply
  Who:       student@sandbox
  Version:   1.9.8
  Created:   2026-12-24 08:53:37.534752 +0000 UTC
`;

const INCIDENT_REPORT = `# Incident report

## What was broken
The pipeline ran every Terraform command from the lab root, but the
configuration lives in terraform/ — it failed with "No configuration
files" until a cd terraform step was added at the top of the script.

## What drifted and how it was reconciled
service-config.json was hand-edited outside Terraform to a different
replicas value. The fixed pipeline's plan showed the resource needing to
be recreated to match the configuration; applying that plan restored
replicas to 3.

## The lock conflict
Two apply -replace runs against slow_deploy were started half a second
apart. Exactly one succeeded; the other failed with a genuine
"Error acquiring the state lock" message and a real Lock Info block.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/service-config.json': '{"region":"us-east-1","replicas":3}',
      'terraform/incident-lock-error.log': LOCK_ERROR,
      'ci/pipeline.sh': FIXED_PIPELINE,
      'INCIDENT-REPORT.md': INCIDENT_REPORT,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-035 — full incident resolved genuinely', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(13);
  });
});

describe('TF-035 — pipeline never fixed', () => {
  it('fails the cd-check when the pipeline still runs from the wrong directory', async () => {
    const brokenPipeline = `#!/bin/sh\nset -eu\nterraform init -input=false\nterraform validate\nterraform plan -out=plan.tfplan\n`;
    expect(
      await statusOf('The fixed pipeline runs its commands against the terraform directory', world({ 'ci/pipeline.sh': brokenPipeline })),
    ).toBe('fail');
  });
});

describe('TF-035 — drift never reconciled', () => {
  it('fails when the file still shows the drifted value', async () => {
    const w = world({ 'terraform/service-config.json': '{"region":"us-east-1","replicas":99}' });
    expect(await statusOf('The file on disk reflects the reconciled value, not the drifted one', w)).toBe('fail');
  });

  it('fails the state-content check when state still records the drifted value', async () => {
    const driftedState = REFERENCE_STATE.replace('\\"replicas\\":3', '\\"replicas\\":99');
    const w = world({ 'terraform/terraform.tfstate': driftedState });
    expect(await statusOf('The drift was reconciled - the config matches what the configuration specifies', w)).toBe(
      'fail',
    );
  });
});

describe('TF-035 — lock conflict never reproduced', () => {
  it('fails when no lock-error log was captured', async () => {
    const w = world();
    delete w.files['terraform/incident-lock-error.log'];
    expect(await statusOf('The lock-conflict output was captured', w)).toBe('fail');
  });
});

describe('TF-035 — incomplete incident report', () => {
  it('fails when a required section is missing', async () => {
    const missingSection = INCIDENT_REPORT.replace('## The lock conflict', '## Something else');
    expect(await statusOf('The report accounts for the lock conflict', world({ 'INCIDENT-REPORT.md': missingSection }))).toBe(
      'fail',
    );
  });
});

describe('TF-035 — filename-only submission', () => {
  it('fails every check with nothing run', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The service config resource is applied', empty)).toBe('fail');
  });
});
