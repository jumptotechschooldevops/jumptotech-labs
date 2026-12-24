/**
 * TF-039 (Incident: Duplicate Resource Address) — TF-EXPANSION-006.
 *
 * Genuine fixture: two files each declaring `local_file.service_manifest`
 * genuinely fail `terraform validate` with "Duplicate resource ...
 * configuration" — confirmed by hand before this lab shipped. The merged
 * reference solution (one block, content unioning both files' original
 * keys) genuinely applies.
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
  const lab = (await realCatalog()).get('TF-039');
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

const MERGED_APP_TF = `
resource "local_file" "service_manifest" {
  filename = "manifest.json"
  content = jsonencode({
    service  = "payments-api"
    region   = "eu-west-1"
    replicas = 3
  })
}
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'service_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [
        {
          schema_version: 0,
          attributes: { content: '{"region":"eu-west-1","replicas":3,"service":"payments-api"}', filename: 'manifest.json' },
        },
      ],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/network.tf': '# networking content merged into app.tf\n',
      'terraform/app.tf': MERGED_APP_TF,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-039 — merged reference solution', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(3);
  });
});

describe('TF-039 — one teams intent lost', () => {
  it('fails when the merged content drops the region (networking teams original key)', async () => {
    const droppedRegion = JSON.parse(REFERENCE_STATE);
    droppedRegion.resources[0].instances[0].attributes.content = '{"replicas":3,"service":"payments-api"}';
    expect(
      await statusOf(
        "The merged manifest keeps both teams' real configuration, not just one side's",
        world({ 'terraform/terraform.tfstate': JSON.stringify(droppedRegion) }),
      ),
    ).toBe('fail');
  });

  it('fails when the merged content drops the replica count (application teams original key)', async () => {
    const droppedReplicas = JSON.parse(REFERENCE_STATE);
    droppedReplicas.resources[0].instances[0].attributes.content = '{"region":"eu-west-1","service":"payments-api"}';
    expect(
      await statusOf(
        "The merged manifest keeps both teams' real configuration, not just one side's",
        world({ 'terraform/terraform.tfstate': JSON.stringify(droppedReplicas) }),
      ),
    ).toBe('fail');
  });
});

describe('TF-039 — filename-only submission', () => {
  it('fails every check with nothing applied', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised — the duplicate declaration was resolved and the configuration genuinely loads', empty)).toBe(
      'fail',
    );
    expect(await statusOf('Exactly one service_manifest resource was applied', empty)).toBe('fail');
  });
});
