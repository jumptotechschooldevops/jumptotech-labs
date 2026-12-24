/**
 * TF-022 (Safe Refactoring with moved Blocks) — TF-EXPANSION-004.
 *
 * Genuine fixtures: the full sequence — apply three root resources, add a
 * module call + three `moved` blocks, `terraform plan` (reporting exactly
 * "Plan: 0 to add, 0 to change, 0 to destroy"), save and apply that plan,
 * export its JSON — was run for real against the Terraform CLI (1.14.6)
 * before this lab shipped. The state and plan-JSON fixtures below are
 * trimmed of hash noise but otherwise record that genuine run; see
 * docs/terraform-expansion/17-task004-lab-designs.md for the full
 * transcript.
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
  const lab = (await realCatalog()).get('TF-022');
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
const INIT_DIRS = ['terraform', 'terraform/.terraform', 'terraform/modules', 'terraform/modules/application'];

const REFERENCE_MAIN = `
module "application" {
  source = "./modules/application"
}

moved {
  from = local_file.app_manifest
  to   = module.application.local_file.app_manifest
}
moved {
  from = random_pet.release_id
  to   = module.application.random_pet.release_id
}
moved {
  from = local_file.release_record
  to   = module.application.local_file.release_record
}
`;

/** Genuine post-migration state (CLI 1.14.6) — no root-level addresses remain. */
const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 4,
  lineage: 'x',
  outputs: {},
  resources: [
    {
      module: 'module.application',
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"app":"estateflow"}', filename: 'app-manifest.json' } }],
    },
    {
      module: 'module.application',
      mode: 'managed',
      type: 'random_pet',
      name: 'release_id',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { id: 'selected-swan', length: 2 } }],
    },
    {
      module: 'module.application',
      mode: 'managed',
      type: 'local_file',
      name: 'release_record',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: 'release: selected-swan\n', filename: 'release-record.txt' } }],
    },
  ],
});

/**
 * Genuine exported plan JSON (`terraform show -json refactor.tfplan`),
 * trimmed. The `after.id` on `random_pet.release_id` genuinely appearing
 * here — and matching `REFERENCE_STATE`'s own pet name — is exactly what
 * `terraform_resource_attribute_in_file` (TF-EXPANSION-005B) checks for;
 * confirmed by hand against a real `terraform show -json` output before
 * this fixture was written (see `32-grading-improvements.md`).
 */
const REFERENCE_PLAN_JSON = JSON.stringify({
  format_version: '1.2',
  terraform_version: '1.14.6',
  resource_changes: [
    { address: 'module.application.local_file.app_manifest', change: { actions: ['no-op'] } },
    {
      address: 'module.application.random_pet.release_id',
      change: { actions: ['no-op'], before: { id: 'selected-swan' }, after: { id: 'selected-swan' } },
    },
    { address: 'module.application.local_file.release_record', change: { actions: ['no-op'] } },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/refactor-plan.json': REFERENCE_PLAN_JSON,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-022 — reference (genuine zero-destruction migration)', () => {
  it('passes every check against the genuine post-migration state and plan JSON', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(16);
  });
});

describe('TF-022 — missing moved blocks fail', () => {
  it('fails when no moved blocks are declared at all', async () => {
    const noMoved = world({ 'terraform/main.tf': 'module "application" {\n  source = "./modules/application"\n}\n' });
    expect(await statusOf('A moved block relocates the app manifest into the module', noMoved)).toBe('fail');
    expect(await statusOf('A moved block relocates the release identifier into the module', noMoved)).toBe('fail');
  });

  it('fails when a moved block names the wrong addresses', async () => {
    const wrongAddress = REFERENCE_MAIN.replace(
      'from = local_file.app_manifest\n  to   = module.application.local_file.app_manifest',
      'from = local_file.app_manifest\n  to   = module.application.local_file.wrong_name',
    );
    expect(
      await statusOf('A moved block relocates the app manifest into the module', world({ 'terraform/main.tf': wrongAddress })),
    ).toBe('fail');
  });
});

describe('TF-022 — resource recreation and incomplete migrations fail', () => {
  it('fails when the original root address still exists (incomplete migration)', async () => {
    const stillAtRoot = JSON.parse(REFERENCE_STATE);
    // Simulate an incomplete migration: the module copy exists, but the
    // original root resource was never removed either.
    stillAtRoot.resources.push({
      mode: 'managed',
      type: 'local_file',
      name: 'app_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"app":"estateflow"}', filename: 'app-manifest.json' } }],
    });
    expect(
      await statusOf(
        'No resource remains at the original root address for the app manifest',
        world({ 'terraform/terraform.tfstate': JSON.stringify(stillAtRoot) }),
      ),
    ).toBe('fail');
  });

  it('fails when the migration plan actually proposes a create/destroy (recreation, not a move)', async () => {
    const recreationPlan = JSON.stringify({
      format_version: '1.2',
      terraform_version: '1.14.6',
      resource_changes: [
        { address: 'local_file.app_manifest', change: { actions: ['delete'] } },
        { address: 'module.application.local_file.app_manifest', change: { actions: ['create'] } },
      ],
    });
    const w = world({ 'terraform/refactor-plan.json': recreationPlan });
    expect(await statusOf('The migration plan proposes no creates', w)).toBe('fail');
    expect(await statusOf('The migration plan proposes no deletes', w)).toBe('fail');
  });

  it('fails when the migration plan was never saved at all', async () => {
    const w = world();
    delete w.files['terraform/refactor-plan.json'];
    expect(await statusOf('The migration plan was saved and exported as JSON evidence', w)).toBe('fail');
  });
});

describe('TF-022 — content changed during the move fails', () => {
  it('fails when the manifest content differs from before the migration', async () => {
    const changedContent = JSON.parse(REFERENCE_STATE);
    changedContent.resources.find((r: { name: string }) => r.name === 'app_manifest').instances[0].attributes.content =
      '{"app":"something-else"}';
    expect(
      await statusOf(
        "The app manifest's content survived the migration unchanged",
        world({ 'terraform/terraform.tfstate': JSON.stringify(changedContent) }),
      ),
    ).toBe('fail');
  });
});

describe('TF-022 — fabricated plan evidence caught (TF-EXPANSION-005B)', () => {
  it('fails when the exported plan names a different pet name than real state has — a guessed fabrication', async () => {
    const guessedPlan = REFERENCE_PLAN_JSON.replace(/selected-swan/g, 'lucky-otter');
    expect(
      await statusOf(
        "The exported plan genuinely reflects this session's own release identifier",
        world({ 'terraform/refactor-plan.json': guessedPlan }),
      ),
    ).toBe('fail');
  });

  it('passes when state has a different real pet name than the original fixture, as long as the plan matches it', async () => {
    const differentState = JSON.parse(REFERENCE_STATE);
    differentState.resources.find((r: { type: string }) => r.type === 'random_pet').instances[0].attributes.id =
      'brave-falcon';
    const matchingPlan = REFERENCE_PLAN_JSON.replace(/selected-swan/g, 'brave-falcon');
    expect(
      await statusOf(
        "The exported plan genuinely reflects this session's own release identifier",
        world({ 'terraform/terraform.tfstate': JSON.stringify(differentState), 'terraform/refactor-plan.json': matchingPlan }),
      ),
    ).toBe('pass');
  });
});

describe('TF-022 — filename-only submission', () => {
  it('fails every state- and config-based check with no Terraform run at all', async () => {
    const filenameOnly: World = { files: { 'terraform/refactor-plan.json': REFERENCE_PLAN_JSON } };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('A moved block relocates the app manifest into the module', filenameOnly)).toBe('fail');
    expect(await statusOf('The app manifest exists at its new module-scoped address', filenameOnly)).toBe('fail');
  });
});
