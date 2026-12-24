/**
 * TF-033 (Capstone: Diagnose and Ship Under Time Pressure) — TF-EXPANSION-005,
 * Priority 1.
 *
 * Genuine fixture: all four faults were fixed one at a time against the
 * real CLI (1.14.6), confirming the progressive-diagnosis order documented
 * in lab.yaml, ending in a real `terraform apply -auto-approve` exit 0.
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
  const lab = (await realCatalog()).get('TF-033');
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

const FIXED_VARIABLES = `
variable "service_name" { type = string }
variable "release_channel" { type = string; default = "canary" }
`;

const FIXED_MAIN = `
locals {
  deploy_tag = "\${var.service_name}-\${var.release_channel}"
}
resource "local_file" "release_notes" {
  filename = "release-notes.json"
  content  = jsonencode({ service = var.service_name, channel = var.release_channel })
}
resource "local_file" "status_page" {
  filename = "status.md"
  content  = "Status for \${local_file.release_notes.filename}\\nTag: \${local.deploy_tag}\\n"
}
`;

const FIXED_OUTPUTS = `
output "release_notes_path" { value = local_file.release_notes.filename }
output "status_page_path"   { value = local_file.status_page.filename }
`;

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'release_notes',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: '{"channel":"canary","service":"checkout-api"}', filename: 'release-notes.json' } }],
    },
    {
      mode: 'managed',
      type: 'local_file',
      name: 'status_page',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: 'Status for release-notes.json\nTag: checkout-api-canary\n', filename: 'status.md' } }],
    },
  ],
  outputs: {
    release_notes_path: { value: 'release-notes.json', type: 'string' },
    status_page_path: { value: 'status.md', type: 'string' },
  },
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/versions.tf': '',
      'terraform/variables.tf': FIXED_VARIABLES,
      'terraform/main.tf': FIXED_MAIN,
      'terraform/outputs.tf': FIXED_OUTPUTS,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/status.md': 'Status for release-notes.json\nTag: checkout-api-canary\n',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-033 — fully fixed reference solution', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(8);
  });
});

describe('TF-033 — fault 2 unfixed (broken resource reference)', () => {
  it('fails the reference check when the typo is still present', async () => {
    const brokenMain = FIXED_MAIN.replace('local_file.release_notes.filename', 'local_file.release_note.filename');
    const w = world({ 'terraform/main.tf': brokenMain });
    expect(await statusOf("The status page genuinely references the release notes' own filename", w)).toBe('fail');
  });
});

describe('TF-033 — fault 4 unfixed (hardcoded output instead of a reference)', () => {
  it('fails the output-derivation check, even though the string looks identical', async () => {
    const hardcodedOutputs = FIXED_OUTPUTS.replace('local_file.status_page.filename', '"status.md"');
    const w = world({ 'terraform/outputs.tf': hardcodedOutputs });
    expect(await statusOf('Output status_page_path is derived from the status page resource', w)).toBe('fail');
  });
});

describe('TF-033 — wrong deploy tag rendering', () => {
  it('fails when status.md renders the wrong tag', async () => {
    const w = world({ 'terraform/status.md': 'Status for release-notes.json\nTag: wrong-tag\n' });
    expect(await statusOf('The status page renders the correct deploy tag', w)).toBe('fail');
  });
});

describe('TF-033 — filename-only submission', () => {
  it('fails every check with no Terraform run at all', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The release notes resource is applied', empty)).toBe('fail');
  });
});
