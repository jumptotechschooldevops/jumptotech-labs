/**
 * TF-014 (Dynamic Blocks) — TF-EXPANSION-005.
 *
 * The fixture represents a plan exported offline with the v1 pod resource.
 * No live cluster or applied state is required.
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
  const lab = (await realCatalog()).get('TF-014');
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
const INIT_DIRS = ['terraform', 'terraform/.terraform'];

/**
 * Genuine, trimmed `terraform show -json plan.tfplan` output from the real
 * reference solution (two dynamic blocks: `env` with the default iterator,
 * `volume_mount` with a custom `iterator = vol`).
 */
const REFERENCE_PLAN_JSON = JSON.stringify({
  format_version: '1.2',
  terraform_version: '1.17.3',
  planned_values: {
    root_module: {
      resources: [
        {
          address: 'kubernetes_pod_v1.app',
          values: {
            metadata: [{name:'app-pod'}],
            spec: [
              {
                container: [
                  {
                    name:'app', image:'nginx',
                    env: [
                      { name: 'LOG_LEVEL', value: 'info' },
                      { name: 'REGION', value: 'local' },
                      { name: 'SERVICE_NAME', value: 'ledger-api' },
                    ],
                    volume_mount: [
                      { name: 'app-config', mount_path: '/etc/app/config' },
                      { name: 'tls-certs', mount_path: '/etc/app/tls' },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    },
  },
  resource_changes: [{ address: 'kubernetes_pod_v1.app', change: { actions: ['create'] } }],
});

const SOURCE = `resource "kubernetes_pod_v1" "app" {
 spec {
  container {
   dynamic "env" {
    for_each = var.service_env
    content {
     name = env.key
     value = env.value
    }
   }
   dynamic "volume_mount" {
    iterator = vol
    for_each = var.config_volumes
    content {
     name = vol.value.name
     mount_path = vol.value.mount_path
    }
   }
  }
 }
}`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: { ...INIT, 'terraform/main.tf': SOURCE, 'terraform/plan.json': REFERENCE_PLAN_JSON, ...overrides },
    dirs: INIT_DIRS,
  };
}

describe('TF-014 — reference solution (genuine plan, kubernetes provider)', () => {
  it('passes every check against the genuine plan JSON', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks).toHaveLength(10);
  });
});

describe('TF-014 — incomplete / incorrect submissions', () => {
  it.each([
    ['ledger-api', 'unrelated'],
    ['info', 'debug'],
    ['local', 'other'],
    ['kubernetes_pod_v1.app', 'kubernetes_pod_v1.unrelated'],
  ])('rejects a plan with the right keys but incorrect %s', async (expected, replacement) => {
    const changed = REFERENCE_PLAN_JSON.replaceAll(expected, replacement);
    const checks = await checksFor(world({ 'terraform/plan.json': changed }));
    expect(checks.some((check) => check.status === 'fail')).toBe(true);
  });

  it('fails when the env dynamic block only generated one entry instead of three', async () => {
    const incompletePlan = JSON.stringify({
      format_version: '1.2',
      resource_changes: [{ address: 'kubernetes_pod_v1.app', change: { actions: ['create'] } }],
      planned_values: {
        root_module: {
          resources: [{ address: 'kubernetes_pod_v1.app', values: { spec: [{ container: [{ env: [{ name: 'SERVICE_NAME', value: 'ledger-api' }], volume_mount: [] }] }] } }],
        },
      },
    });
    expect(
      await statusOf("The exported plan includes LOG_LEVEL=info as an environment entry", world({ 'terraform/plan.json': incompletePlan })),
    ).toBe('fail');
  });

  it('fails when no plan was ever saved', async () => {
    const w = world();
    delete w.files['terraform/plan.json'];
    expect(await statusOf('The plan was saved and exported as JSON', w)).toBe('fail');
  });

  it('fails when the file exists but is not a genuine plan document', async () => {
    const notAPlan = world({ 'terraform/plan.json': '{"hand":"typed","not":"terraform"}' });
    expect(await statusOf('The export contains the resource_changes field', notAPlan)).toBe('fail');
  });
});

describe('TF-014 — filename-only submission', () => {
  it('fails every check with no Terraform run at all', async () => {
    const filenameOnly: World = { files: { 'terraform/plan.json': '{}' } };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('The export contains the resource_changes field', filenameOnly)).toBe('fail');
  });
});

describe('TF-014 structural evidence', () => {
  it.each(['', '# dynamic "env" {}', SOURCE.replace('iterator = vol','iterator = wrong'),
    SOURCE.replace('env.key','"env.key"'), SOURCE.replace('vol.value.name','vol.name'),
    SOURCE.replace('var.service_env','local.service_env'), SOURCE.replace('dynamic "env"', 'env'),
    SOURCE.replace('container {','container {\n env {}')])('rejects unrelated or incorrect HCL with a correct plan %#', async text => {
    expect((await checksFor(world({'terraform/main.tf':text}))).some(c => c.status === 'fail')).toBe(true);
  });
  it('rejects expected strings hidden outside the pod', async () => {
    const plan = JSON.parse(REFERENCE_PLAN_JSON);
    plan.decoy = plan.planned_values.root_module.resources[0].values.spec.pop();
    expect((await checksFor(world({'terraform/plan.json': JSON.stringify(plan)}))).some(c => c.status === 'fail')).toBe(true);
  });
});
