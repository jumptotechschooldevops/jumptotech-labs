/**
 * TF-028 (State Locking and Concurrent Apply Safety) — TF-EXPANSION-005,
 * Priority 3.
 *
 * Genuine fixture: two real `terraform apply -auto-approve` processes
 * started 0.5s apart against a `terraform_data` resource with a
 * `sleep 3` local-exec provisioner (CLI 1.14.6) — the second genuinely
 * failed with Terraform's own lock-conflict error, captured below
 * verbatim except for the machine-specific `Who` line.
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
  const lab = (await realCatalog()).get('TF-028');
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

const REFERENCE_LOCK_ERROR = `
Error: Error acquiring the state lock

Error message: resource temporarily unavailable
Lock Info:
  ID:        65e16611-05c0-f2d6-631c-24d6d48838c8
  Path:      terraform.tfstate
  Operation: OperationTypeApply
  Who:       student@sandbox
  Version:   1.9.8
  Created:   2026-12-24 08:50:14.750452 +0000 UTC
  Info:

Terraform acquires a state lock to protect the state from being written
by multiple users at the same time. Please resolve the issue above and try
again.
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.9.8',
  resources: [
    {
      mode: 'managed',
      type: 'terraform_data',
      name: 'slow_rollout',
      provider: 'provider["terraform.io/builtin/terraform"]',
      instances: [{ schema_version: 0, attributes: { input: 'rollout-1', id: '2991bc7d-a61e-a843-f39f-a9b52f29fcd8' } }],
    },
  ],
});

const LOCK_NOTES = `# Lock notes

The Lock Info's ID is a unique identifier for this specific lock
acquisition, Path is the state file the lock protects, and Operation
records which Terraform command currently holds it.

Running with -lock=false is dangerous, not merely inconvenient, because
it lets two concurrent applies both write to the same state file with no
coordination at all, silently corrupting whichever one finishes last.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/lock-error.log': REFERENCE_LOCK_ERROR,
      'LOCK-NOTES.md': LOCK_NOTES,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-028 — reference solution, genuine lock conflict reproduced', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(9);
  });
});

describe('TF-028 — no genuine conflict reproduced', () => {
  it('fails when lock-error.log is missing entirely', async () => {
    const w = world();
    delete w.files['terraform/lock-error.log'];
    expect(await statusOf('The lock-conflict output was captured to lock-error.log', w)).toBe('fail');
  });

  it('fails when the captured output is not a real lock error', async () => {
    const w = world({ 'terraform/lock-error.log': 'Apply complete! Resources: 1 added, 0 changed, 0 destroyed.\n' });
    expect(await statusOf('The captured output is a genuine lock-acquisition failure', w)).toBe('fail');
  });

  it('fails when the Lock Info block is absent even though the error text is present', async () => {
    const w = world({ 'terraform/lock-error.log': 'Error: Error acquiring the state lock\n' });
    expect(await statusOf('The captured output includes a real Lock Info block', w)).toBe('fail');
  });
});

describe('TF-028 — notes quality', () => {
  it('fails when the notes never address -lock=false', async () => {
    const w = world({ 'LOCK-NOTES.md': 'Locks are good. Conflicts are bad. Be careful.' });
    expect(await statusOf('The notes address why -lock=false is dangerous, not merely inconvenient', w)).toBe('fail');
  });

  it('fails placeholder text', async () => {
    const w = world({ 'LOCK-NOTES.md': 'Lorem ipsum dolor sit amet -lock=false.' });
    expect(await statusOf('The notes are genuinely written, not placeholder text', w)).toBe('fail');
  });
});

describe('TF-028 — filename-only submission', () => {
  it('fails every check with no Terraform run at all', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('The slow_rollout resource was applied by whichever run won the lock', empty)).toBe('fail');
  });
});
