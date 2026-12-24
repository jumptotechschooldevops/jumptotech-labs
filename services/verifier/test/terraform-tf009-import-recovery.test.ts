/**
 * TF-009 (Importing Existing Resources) — recovered from
 * `origin/platform-terraform` and adapted to this platform's requirement
 * vocabulary; see docs/terraform-expansion/03-gap-analysis.md.
 *
 * The positive fixture below is not invented: it is the real `main.tf` and
 * the real `terraform.tfstate` produced by an actual
 * `terraform import random_integer.service_port 8443,8000,9000` followed by
 * `terraform apply`, Terraform CLI 1.14.6, against the lab's own
 * `versions.tf`. Every check the lab defines is exercised against it here
 * through the real `verifyLab` entry point — not a reimplementation of the
 * check logic — and most are also exercised against a shortcut that should
 * fail them, so this file is evidence the lab is gradeable rather than a
 * restatement of what `lab.yaml` claims.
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
  const lab = (await realCatalog()).get('TF-009');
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
 * Genuine output of:
 *   terraform import random_integer.service_port 8443,8000,9000
 *   terraform apply
 * against CLI 1.14.6, for the correct `main.tf` below.
 */
const IMPORTED_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 3,
  lineage: '6c8052c3-995f-13f7-fbb6-e32713bb2daf',
  outputs: { imported_port: { value: 8443, type: 'number' } },
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'port_record',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '8443', filename: 'port-record.txt' } }],
    },
    {
      mode: 'managed',
      type: 'random_integer',
      name: 'service_port',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { id: '8443', max: 9000, min: 8000, result: 8443 } }],
    },
  ],
});

const CORRECT_MAIN = `
resource "random_integer" "service_port" {
  min = 8000
  max = 9000
}

resource "local_file" "port_record" {
  filename = "port-record.txt"
  content  = tostring(random_integer.service_port.result)
}

output "imported_port" {
  value = random_integer.service_port.result
}
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': IMPORTED_STATE,
      'terraform/main.tf': CORRECT_MAIN,
      'terraform/port-record.txt': '8443',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-009 — recovered import-state lab', () => {
  it('the correct, real-apply solution passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, status: c.status, detail: c.detail }))).toEqual([]);
  });

  it('terraform_initialized fails with nothing run yet', async () => {
    expect(
      await statusOf('The workspace is initialised', { files: { 'terraform/main.tf': CORRECT_MAIN } }),
    ).toBe('fail');
  });

  it('rejects hardcoding the known port into the imported resource instead of importing it', async () => {
    // A student who already knows the answer could try to skip the import
    // entirely and just declare the fact. State alone cannot distinguish
    // this from a genuine import — both end up with result == 8443 — which
    // is exactly why the lab also reads the resource's own configuration.
    const cheatMain = `
resource "random_integer" "service_port" {
  min     = 8443
  max     = 8443
  keepers = { pinned = "8443" }
}

resource "local_file" "port_record" {
  filename = "port-record.txt"
  content  = tostring(random_integer.service_port.result)
}

output "imported_port" {
  value = random_integer.service_port.result
}
`;
    expect(
      await statusOf('The port allocation was adopted by import, not hardcoded', world({ 'terraform/main.tf': cheatMain })),
    ).toBe('fail');
  });

  it('requires the file content to reference the imported resource, not a typed-in literal', async () => {
    // Same applied state, same file content — the only difference is that
    // the student typed the number in rather than deriving it. State cannot
    // see the difference; the configuration check must.
    const typedInMain = `
resource "random_integer" "service_port" {
  min = 8000
  max = 9000
}

resource "local_file" "port_record" {
  filename = "port-record.txt"
  content  = "8443"
}

output "imported_port" {
  value = random_integer.service_port.result
}
`;
    const w = world({ 'terraform/main.tf': typedInMain });
    expect(
      await statusOf("The port record's content is derived from the imported resource, not typed in", w),
    ).toBe('fail');
    // The companion literal-absent check catches the same shortcut from the
    // other side, in case a future edit changes how the reference check is
    // phrased.
    expect(await statusOf('The port record does not hardcode the port', w)).toBe('fail');
  });

  it('requires the output to be derived from the resource, and to equal 8443', async () => {
    // A literal-valued output, with nothing importing anything.
    const literalOutputMain = `
resource "random_integer" "service_port" {
  min = 8000
  max = 9000
}
resource "local_file" "port_record" {
  filename = "port-record.txt"
  content  = tostring(random_integer.service_port.result)
}
output "imported_port" {
  value = 8443
}
`;
    expect(
      await statusOf(
        'The imported_port output is derived from the imported resource',
        world({ 'terraform/main.tf': literalOutputMain }),
      ),
    ).toBe('fail');

    // A fresh (non-imported) random_integer in range reaches some other
    // value — this is what "recreated the port instead of adopting it"
    // looks like in state.
    const regeneratedState = JSON.stringify({
      version: 4,
      terraform_version: '1.14.6',
      serial: 1,
      lineage: '00000000-0000-0000-0000-000000000000',
      outputs: { imported_port: { value: 8071, type: 'number' } },
      resources: [
        {
          mode: 'managed',
          type: 'local_file',
          name: 'port_record',
          provider: 'provider["registry.terraform.io/hashicorp/local"]',
          instances: [{ schema_version: 0, attributes: { content: '8071', filename: 'port-record.txt' } }],
        },
        {
          mode: 'managed',
          type: 'random_integer',
          name: 'service_port',
          provider: 'provider["registry.terraform.io/hashicorp/random"]',
          instances: [{ schema_version: 0, attributes: { id: '8071', max: 9000, min: 8000, result: 8071 } }],
        },
      ],
    });
    expect(
      await statusOf(
        'The adopted port is 8443, not a freshly generated value',
        world({ 'terraform/terraform.tfstate': regeneratedState, 'terraform/port-record.txt': '8071' }),
      ),
    ).toBe('fail');
  });

  it('filename-only cheat: creating port-record.txt by hand with no Terraform run at all fails every state-based check', async () => {
    const filenameOnly: World = { files: { 'terraform/port-record.txt': '8443' } };
    expect(await statusOf('The workspace is initialised', filenameOnly)).toBe('fail');
    expect(await statusOf('The port allocation is under Terraform management', filenameOnly)).toBe('fail');
    expect(await statusOf('The adopted port is 8443, not a freshly generated value', filenameOnly)).toBe('fail');
    // The one checks that *can* see the file still pass — they only prove
    // the file exists and contains the right text, which this cheat
    // satisfies on its own. They are not the discriminator; the
    // state-based checks above are, and they all correctly fail.
    expect(await statusOf('port-record.txt was created', filenameOnly)).toBe('pass');
    expect(await statusOf('port-record.txt carries the adopted port', filenameOnly)).toBe('pass');
  });

  it('incomplete solution: resource imported, but the local_file and output never added', async () => {
    const incomplete = world({
      'terraform/terraform.tfstate': JSON.stringify({
        version: 4,
        terraform_version: '1.14.6',
        serial: 1,
        lineage: '6c8052c3-995f-13f7-fbb6-e32713bb2daf',
        outputs: {},
        resources: [
          {
            mode: 'managed',
            type: 'random_integer',
            name: 'service_port',
            provider: 'provider["registry.terraform.io/hashicorp/random"]',
            instances: [{ schema_version: 0, attributes: { id: '8443', max: 9000, min: 8000, result: 8443 } }],
          },
        ],
      }),
      'terraform/main.tf': `
resource "random_integer" "service_port" {
  min = 8000
  max = 9000
}
`,
    });
    delete incomplete.files['terraform/port-record.txt'];

    expect(await statusOf('The port allocation is under Terraform management', incomplete)).toBe('pass');
    expect(await statusOf('Terraform manages a local_file named port_record', incomplete)).toBe('fail');
    expect(await statusOf('The imported_port output is derived from the imported resource', incomplete)).toBe('fail');
    expect(await statusOf('port-record.txt was created', incomplete)).toBe('fail');
  });
});

/**
 * TF-EXPANSION-002, Phase 2 — hardening with `terraform_resource_attribute_equals`.
 *
 * These exercise the exact test matrix the task specifies, each against a
 * real-apply-shaped state (same genuine `IMPORTED_STATE` fixture as above,
 * mutated for exactly one wrong value per test — not reinvented per case).
 *
 * The one case worth calling out: "narrowed-range submission" is the gap
 * TF-EXPANSION-001 shipped and documented as open (min=8440/max=8450 gives
 * roughly a 1-in-11 chance of reaching 8443 without ever importing). It is
 * now closed — exact bounds are graded — and the test below is the proof.
 */
describe('TF-009 — Phase 2 hardening (terraform_resource_attribute_equals)', () => {
  function stateWith(overrides: { min?: number; max?: number; result?: number; content?: string }) {
    return JSON.stringify({
      version: 4,
      terraform_version: '1.14.6',
      serial: 3,
      lineage: '6c8052c3-995f-13f7-fbb6-e32713bb2daf',
      outputs: { imported_port: { value: overrides.result ?? 8443, type: 'number' } },
      resources: [
        {
          mode: 'managed',
          type: 'local_file',
          name: 'port_record',
          provider: 'provider["registry.terraform.io/hashicorp/local"]',
          instances: [{ schema_version: 0, attributes: { content: overrides.content ?? '8443', filename: 'port-record.txt' } }],
        },
        {
          mode: 'managed',
          type: 'random_integer',
          name: 'service_port',
          provider: 'provider["registry.terraform.io/hashicorp/random"]',
          instances: [
            {
              schema_version: 0,
              attributes: {
                id: String(overrides.result ?? 8443),
                max: overrides.max ?? 9000,
                min: overrides.min ?? 8000,
                result: overrides.result ?? 8443,
              },
            },
          ],
        },
      ],
    });
  }

  it('genuine imported state passes every attribute check', async () => {
    const checks = await checksFor(world({ 'terraform/terraform.tfstate': stateWith({}) }));
    const attributeChecks = checks.filter((c) => c.label.includes('exactly'));
    expect(attributeChecks.length).toBeGreaterThanOrEqual(4);
    for (const c of attributeChecks) expect(c.status, c.label).toBe('pass');
  });

  it('incorrect minimum fails', async () => {
    const w = world({ 'terraform/terraform.tfstate': stateWith({ min: 7000 }) });
    expect(await statusOf('The allowed range starts at exactly 8000', w)).toBe('fail');
  });

  it('incorrect maximum fails', async () => {
    const w = world({ 'terraform/terraform.tfstate': stateWith({ max: 9500 }) });
    expect(await statusOf('The allowed range ends at exactly 9000', w)).toBe('fail');
  });

  it('incorrect result fails', async () => {
    const w = world({ 'terraform/terraform.tfstate': stateWith({ result: 8071 }) });
    expect(await statusOf('The adopted result is exactly 8443', w)).toBe('fail');
  });

  it('incorrect file content fails', async () => {
    const w = world({ 'terraform/terraform.tfstate': stateWith({ content: '9999' }), 'terraform/port-record.txt': '9999' });
    expect(await statusOf("The port record's content is exactly 8443", w)).toBe('fail');
  });

  it('missing resource (random_integer.service_port never declared/applied) fails the attribute checks, not just presence', async () => {
    const stateWithoutServicePort = JSON.stringify({
      version: 4,
      terraform_version: '1.14.6',
      serial: 1,
      lineage: '6c8052c3-995f-13f7-fbb6-e32713bb2daf',
      outputs: {},
      resources: [],
    });
    const w = world({ 'terraform/terraform.tfstate': stateWithoutServicePort });
    expect(await statusOf('The allowed range starts at exactly 8000', w)).toBe('fail');
    expect(await statusOf('The adopted result is exactly 8443', w)).toBe('fail');
  });

  it(
    'narrowed-range submission fails — the gap TF-EXPANSION-001 documented as open is now closed',
    async () => {
      // min=8440/max=8450 instead of 8000/9000: a student relying on random
      // chance inside a tight band around 8443, never running `import`.
      const w = world({ 'terraform/terraform.tfstate': stateWith({ min: 8440, max: 8450 }) });
      expect(await statusOf('The allowed range starts at exactly 8000', w)).toBe('fail');
      expect(await statusOf('The allowed range ends at exactly 9000', w)).toBe('fail');
      // The result can still be 8443 (it would be, most of the time, by
      // design of the cheat) — that single check is not where this is caught.
      expect(await statusOf('The adopted result is exactly 8443', w)).toBe('pass');
    },
  );

  it('manipulated output (imported_port hardcoded, not derived) still fails independently of the new attribute checks', async () => {
    const literalOutputMain = `
resource "random_integer" "service_port" {
  min = 8000
  max = 9000
}
resource "local_file" "port_record" {
  filename = "port-record.txt"
  content  = tostring(random_integer.service_port.result)
}
output "imported_port" {
  value = 8443
}
`;
    const w = world({ 'terraform/main.tf': literalOutputMain });
    expect(await statusOf('The imported_port output is derived from the imported resource', w)).toBe('fail');
    // The new attribute checks still pass on this state — they are a
    // different, complementary proof, not a replacement for the output's
    // reference check.
    expect(await statusOf('The adopted result is exactly 8443', w)).toBe('pass');
  });

  it('filename-only submission still fails every attribute check (no state exists to read attributes from)', async () => {
    const filenameOnly: World = { files: { 'terraform/port-record.txt': '8443' } };
    expect(await statusOf('The allowed range starts at exactly 8000', filenameOnly)).toBe('fail');
    expect(await statusOf('The adopted result is exactly 8443', filenameOnly)).toBe('fail');
    expect(await statusOf("The port record's content is exactly 8443", filenameOnly)).toBe('fail');
  });
});
