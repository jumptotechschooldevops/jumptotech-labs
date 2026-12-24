/**
 * TF-047 (Interview Challenge: State Recovery and Drift Investigation) — TF-EXPANSION-007.
 *
 * Genuine fixture: confirmed by hand, against a real captured apply (never
 * hand-fabricated), that `terraform plan` reports both
 * `local_file.service_config` (drifted) and `random_integer.service_port`
 * (removed from state) as "will be created" — the same symbol, two
 * unrelated causes — and that `terraform import
 * random_integer.service_port 8750,8000,9000` preserves the exact legacy
 * value rather than regenerating it.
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
  const lab = (await realCatalog()).get('TF-047');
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

function stateWith(opts: { includePort: boolean; portResult?: number }) {
  const resources: unknown[] = [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'service_config',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { filename: 'service-config.json', content: '{"replicas":3}' } }],
    },
  ];
  if (opts.includePort) {
    resources.push({
      mode: 'managed',
      type: 'random_integer',
      name: 'service_port',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { min: 8000, max: 9000, result: opts.portResult } }],
    });
  }
  return JSON.stringify({ version: 4, terraform_version: '1.14.6', resources });
}

const INVESTIGATION_NOTE = `# Investigation

random_integer.service_port was missing from state entirely and needed
import to preserve its real existing value of 8750 without regenerating
it.

local_file.service_config was present in state but had drifted — its
real on-disk file no longer matched the configuration — and a plain
apply reconciled it back.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/legacy-port.txt': 'port: 8750\n',
      'terraform/service-config.json': '{"replicas":3}',
      'terraform/terraform.tfstate': stateWith({ includePort: true, portResult: 8750 }),
      'INVESTIGATION.md': INVESTIGATION_NOTE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-047 — reference recovery, imported value preserved and drift reconciled', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(9);
  });
});

describe('TF-047 — import never performed, value regenerated instead', () => {
  it('fails the preserved-value check', async () => {
    const w = world({ 'terraform/terraform.tfstate': stateWith({ includePort: true, portResult: 8123 }) });
    expect(await statusOf('The port allocation was adopted at its exact existing value, never regenerated', w)).toBe('fail');
  });
});

describe('TF-047 — port resource still missing from state', () => {
  it('fails every random_integer check', async () => {
    const w = world({ 'terraform/terraform.tfstate': stateWith({ includePort: false }) });
    expect(await statusOf('The port allocation was adopted at its exact existing value, never regenerated', w)).toBe('fail');
    expect(await statusOf('The allowed range starts at exactly 8000', w)).toBe('fail');
  });
});

describe('TF-047 — drift never reconciled', () => {
  it('fails the config-file content check', async () => {
    const w = world({ 'terraform/service-config.json': '{"replicas":7}' });
    expect(await statusOf('The drifted config file was reconciled back to the configuration', w)).toBe('fail');
  });
});

describe('TF-047 — filename-only submission', () => {
  it('fails every check with nothing done', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The investigation write-up exists at the lab root', empty)).toBe('fail');
  });
});
