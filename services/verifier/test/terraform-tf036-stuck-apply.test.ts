/**
 * TF-036 (Incident: Stuck Terraform Apply) — TF-EXPANSION-006.
 *
 * Genuine fixture: a real `terraform apply` against this lab's own
 * reference solution, inside the actual sandbox image
 * (`jumptotech/lab-terraform:latest`, `--network none`), genuinely
 * completed in ~5.5s wall-clock — the "stuck" resource's command is
 * bounded by a real `timeout 5`, confirmed present in the sandbox
 * (`/usr/bin/timeout`). Nothing here hangs.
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
  const lab = (await realCatalog()).get('TF-036');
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

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'terraform_data',
      name: 'healthy_rollout',
      provider: 'provider["terraform.io/builtin/terraform"]',
      instances: [{ schema_version: 0, attributes: { input: 'release-ledger-api' } }],
    },
    {
      mode: 'managed',
      type: 'terraform_data',
      name: 'stuck_rollout',
      provider: 'provider["terraform.io/builtin/terraform"]',
      instances: [{ schema_version: 0, attributes: { input: 'release-payments-api' } }],
    },
  ],
});

const REFERENCE_LOG = 'rollout complete\nNEVER COMPLETED ON ITS OWN - bounded by timeout after 5s\n';

const REFERENCE_DIAGNOSIS = `# Diagnosis

## Which resource was genuinely stuck
terraform_data.stuck_rollout never completed on its own - its own log
line says so plainly, after being force-stopped by a 5 second timeout.

## Which resource was only slow
terraform_data.healthy_rollout simply took 3 seconds to do real work and
then genuinely finished. Duration alone never proves anything is stuck;
the log line confirming non-completion is what does.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/rollout.log': REFERENCE_LOG,
      'DIAGNOSIS.md': REFERENCE_DIAGNOSIS,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-036 — reference solution, genuinely bounded', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(10);
  });
});

describe('TF-036 — missing real evidence', () => {
  it('fails when rollout.log was never produced', async () => {
    const w = world();
    delete w.files['terraform/rollout.log'];
    expect(await statusOf('The rollout log was genuinely produced by running the apply', w)).toBe('fail');
  });

  it('fails when the stuck evidence line is missing (student typed a fake log)', async () => {
    const w = world({ 'terraform/rollout.log': 'rollout complete\n' });
    expect(await statusOf("The stuck resource's real non-completion evidence is present", w)).toBe('fail');
  });
});

describe('TF-036 — wrong diagnosis', () => {
  it('fails when the diagnosis never names stuck_rollout', async () => {
    const wrongDiagnosis = REFERENCE_DIAGNOSIS.replace(/stuck_rollout/g, 'something_else');
    expect(await statusOf('The diagnosis names stuck_rollout specifically, not a guess', world({ 'DIAGNOSIS.md': wrongDiagnosis }))).toBe(
      'fail',
    );
  });

  it('fails placeholder text', async () => {
    const w = world({ 'DIAGNOSIS.md': 'Lorem ipsum dolor sit amet stuck_rollout healthy_rollout.' });
    expect(await statusOf('The diagnosis is genuinely written, not placeholder text', w)).toBe('fail');
  });
});

describe('TF-036 — filename-only submission', () => {
  it('fails every check with nothing applied', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('The healthy rollout resource was applied', empty)).toBe('fail');
    expect(await statusOf('The written diagnosis exists at the lab root', empty)).toBe('fail');
  });
});
