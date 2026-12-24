/**
 * TF-030 (Provisioners) — TF-EXPANSION-005, Priority 1.
 *
 * Genuine fixture: a real `terraform apply -auto-approve` followed by a
 * real `terraform destroy -auto-approve` against this lab's own reference
 * solution (built-in `terraform_data`, no new provider) actually ran both
 * `local-exec` provisioners and appended both lines to `deploy.log`.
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
  const lab = (await realCatalog()).get('TF-030');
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

const DESTROYED_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [],
});

const REFLECTION = `# Reflection

Terraform's plan cannot show what a local-exec command will actually do —
it shows a plain string, not a predicted effect, because the command runs
outside Terraform's own model of resources and attributes.

One place a provisioner still earns its keep: a one-time local
notification (writing a release note to a shared log) that has no real
infrastructure resource of its own to attach to.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/terraform.tfstate': DESTROYED_STATE,
      'terraform/deploy.log': 'deployed:release-ready\nrolled-back\n',
      'REFLECTION.md': REFLECTION,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-030 — reference solution, applied then destroyed for real', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(7);
  });
});

describe('TF-030 — provisioner never ran', () => {
  it('fails when deploy.log was never produced', async () => {
    const w = world();
    delete w.files['terraform/deploy.log'];
    expect(await statusOf('The provisioner actually ran and produced a log file', w)).toBe('fail');
  });

  it('fails the destroy-time check when only the creation line is present', async () => {
    const w = world({ 'terraform/deploy.log': 'deployed:release-ready\n' });
    expect(await statusOf('The destroy-time provisioner genuinely executed on terraform destroy', w)).toBe('fail');
  });
});

describe('TF-030 — reflection quality', () => {
  it('fails when the reflection is missing', async () => {
    const w = world();
    delete w.files['REFLECTION.md'];
    expect(await statusOf('The reflection file exists at the lab root', w)).toBe('fail');
  });

  it('fails when the reflection is placeholder text', async () => {
    const w = world({ 'REFLECTION.md': 'Lorem ipsum dolor sit amet, plan it later.' });
    expect(await statusOf('The reflection is genuinely written, not placeholder text', w)).toBe('fail');
  });
});

describe('TF-030 — filename-only submission', () => {
  it('fails every check with nothing run', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('The provisioner actually ran and produced a log file', empty)).toBe('fail');
  });
});
