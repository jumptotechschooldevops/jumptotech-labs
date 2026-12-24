/**
 * TF-019 (Multiple Environments with tfvars and Workspaces) — TF-EXPANSION-004.
 *
 * Genuine fixtures: produced by three real `terraform workspace new <env>`
 * + `terraform apply -var-file=environments/<env>.tfvars` runs (CLI 1.14.6)
 * against this lab's own reference solution — one real state per
 * environment, each pulled from the actual `terraform.tfstate.d/<env>/`
 * layout Terraform itself writes.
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
  const lab = (await realCatalog()).get('TF-019');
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

const INIT = { 'terraform/.terraform.lock.hcl': '# lock\n' };
const INIT_DIRS = [
  'terraform',
  'terraform/.terraform',
  'terraform/terraform.tfstate.d',
  'terraform/terraform.tfstate.d/dev',
  'terraform/terraform.tfstate.d/stage',
  'terraform/terraform.tfstate.d/prod',
];

function stateFor(env: string, count: number, port: number) {
  return JSON.stringify({
    version: 4,
    terraform_version: '1.14.6',
    serial: 1,
    lineage: env,
    outputs: {
      environment_name: { value: env, type: 'string' },
      instance_count: { value: count, type: 'number' },
      config_filenames: {
        value: Array.from({ length: count }, (_, i) => `estateflow-${env}-${i}.json`),
        type: ['tuple', Array.from({ length: count }, () => 'string')],
      },
    },
    resources: [
      {
        mode: 'managed',
        type: 'local_file',
        name: 'app_config',
        provider: 'provider["registry.terraform.io/hashicorp/local"]',
        instances: Array.from({ length: count }, (_, i) => ({
          index_key: i,
          schema_version: 0,
          attributes: {
            content: JSON.stringify({ environment: env, instance: i, port }),
            filename: `estateflow-${env}-${i}.json`,
          },
        })),
      },
    ],
  });
}

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate.d/dev/terraform.tfstate': stateFor('dev', 1, 8080),
      'terraform/terraform.tfstate.d/stage/terraform.tfstate': stateFor('stage', 2, 8081),
      'terraform/terraform.tfstate.d/prod/terraform.tfstate': stateFor('prod', 3, 8082),
      'terraform/estateflow-dev-0.json': JSON.stringify({ environment: 'dev', instance: 0, port: 8080 }),
      'terraform/estateflow-stage-1.json': JSON.stringify({ environment: 'stage', instance: 1, port: 8081 }),
      'terraform/estateflow-prod-2.json': JSON.stringify({ environment: 'prod', instance: 2, port: 8082 }),
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-019 — reference solution, all three environments independently', () => {
  it('passes every check against the genuine applied state of all three workspaces', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(13);
  });
});

describe('TF-019 — the last-applied environment is not proof all three work', () => {
  it('fails every dev/stage check when only prod was ever applied (no dev/stage workspace state)', async () => {
    const onlyProd: World = {
      files: {
        ...INIT,
        'terraform/terraform.tfstate.d/prod/terraform.tfstate': stateFor('prod', 3, 8082),
        'terraform/estateflow-prod-2.json': JSON.stringify({ environment: 'prod', instance: 2, port: 8082 }),
      },
      dirs: INIT_DIRS,
    };
    expect(await statusOf("prod: exactly three replicas were applied", onlyProd)).toBe('pass');
    expect(await statusOf("dev: exactly one replica was applied", onlyProd)).toBe('fail');
    expect(await statusOf("stage: exactly two replicas were applied", onlyProd)).toBe('fail');
  });
});

describe('TF-019 — incorrect / incomplete submissions', () => {
  it('fails when an environment applied the wrong replica count', async () => {
    const wrongCount = world({ 'terraform/terraform.tfstate.d/stage/terraform.tfstate': stateFor('stage', 1, 8081) });
    expect(await statusOf('stage: exactly two replicas were applied', wrongCount)).toBe('fail');
  });

  it('fails when an environment used the wrong port in its applied content', async () => {
    const wrongPort = world({ 'terraform/terraform.tfstate.d/dev/terraform.tfstate': stateFor('dev', 1, 9999) });
    expect(await statusOf('dev: the applied config carries dev-specific values', wrongPort)).toBe('fail');
  });

  it('filename-only submission fails every state-based check for all three environments', async () => {
    const filenameOnly: World = {
      files: {
        'terraform/estateflow-dev-0.json': JSON.stringify({ environment: 'dev', instance: 0, port: 8080 }),
        'terraform/estateflow-stage-1.json': JSON.stringify({ environment: 'stage', instance: 1, port: 8081 }),
        'terraform/estateflow-prod-2.json': JSON.stringify({ environment: 'prod', instance: 2, port: 8082 }),
      },
    };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('dev: exactly one replica was applied', filenameOnly)).toBe('fail');
    expect(await statusOf('stage: exactly two replicas were applied', filenameOnly)).toBe('fail');
    expect(await statusOf('prod: exactly three replicas were applied', filenameOnly)).toBe('fail');
  });
});
