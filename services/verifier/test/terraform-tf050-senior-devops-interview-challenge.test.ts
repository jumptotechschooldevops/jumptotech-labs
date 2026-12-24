/**
 * TF-050 (Senior DevOps Terraform Interview Challenge) — TF-EXPANSION-007.
 *
 * Genuine fixture: confirmed by hand, against a real `terraform apply`,
 * that a variable validation block, a sensitive variable, and two fixed
 * outputs all build and apply together exactly as the spec describes.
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
  const lab = (await realCatalog()).get('TF-050');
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

const REFERENCE_MAIN = `
variable "environment" {
  type    = string
  default = "production"
  validation {
    condition     = contains(["dev", "staging", "production"], var.environment)
    error_message = "environment must be one of dev, staging, production"
  }
}

variable "database_password" {
  type      = string
  sensitive = true
  default   = "training-fixture-value-never-real"
}

resource "local_file" "deployment_manifest" {
  filename = "deploy/manifest.json"
  content  = jsonencode({ replicas = 3 })
}

output "manifest_path" {
  value = local_file.deployment_manifest.filename
}

output "replica_count" {
  value = 3
}
`;

const UNVALIDATED_MAIN = `
variable "environment" {
  type    = string
  default = "production"
}

variable "database_password" {
  type      = string
  sensitive = true
  default   = "training-fixture-value-never-real"
}

resource "local_file" "deployment_manifest" {
  filename = "deploy/manifest.json"
  content  = jsonencode({ replicas = 3 })
}

output "manifest_path" {
  value = local_file.deployment_manifest.filename
}

output "replica_count" {
  value = 3
}
`;

const UNSENSITIVE_MAIN = REFERENCE_MAIN.replace('sensitive = true\n  ', '');

const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  outputs: {
    manifest_path: { value: 'deploy/manifest.json', type: 'string' },
    replica_count: { value: 3, type: 'number' },
  },
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'deployment_manifest',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { filename: 'deploy/manifest.json', content: '{"replicas":3}' } }],
    },
  ],
});

const ANSWERS = `# Answers

1. Terraform state always stores every value in plaintext, regardless of
   sensitive marking - sensitive only redacts the CLI display.
2. A committed lock file lets everyone install the same, already-verified
   checksum instead of trusting whatever their own environment resolves.
3. Applying a previously-saved plan file is dangerous once it has gone
   stale - the configuration may have changed since it was saved, and
   apply will not tell you.
`;

const DECISIONS = `# Decisions

Used a single local_file resource for the manifest, since the spec only
requires a path and a replica count to be published, not any specific
real infrastructure.
`;

const STAKEHOLDER_SUMMARY = `# Summary

We deployed the checkout service's configuration file for the chosen
environment. It lists three running copies of the service, and the
database password used to reach it is never shown on screen when the
deployment runs, protecting it from accidental exposure.
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/.terraform.lock.hcl': '# lock\n',
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'ANSWERS.md': ANSWERS,
      'DECISIONS.md': DECISIONS,
      'STAKEHOLDER-SUMMARY.md': STAKEHOLDER_SUMMARY,
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-050 — reference build, every deliverable complete', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(15);
  });
});

describe('TF-050 — environment input never validated', () => {
  it('fails the validation check', async () => {
    const w = world({ 'terraform/main.tf': UNVALIDATED_MAIN });
    expect(await statusOf('The environment input is structurally restricted to dev, staging, and production', w)).toBe('fail');
  });
});

describe('TF-050 — database_password never marked sensitive', () => {
  it('fails the sensitive-variable check', async () => {
    const w = world({ 'terraform/main.tf': UNSENSITIVE_MAIN });
    expect(await statusOf('The database_password input is marked sensitive', w)).toBe('fail');
  });
});

describe('TF-050 — wrong replica count published', () => {
  it('fails the replica_count output check', async () => {
    const w = world({
      'terraform/terraform.tfstate': JSON.stringify({
        version: 4,
        terraform_version: '1.14.6',
        outputs: { manifest_path: { value: 'deploy/manifest.json', type: 'string' }, replica_count: { value: 5, type: 'number' } },
        resources: [],
      }),
    });
    expect(await statusOf('replica_count publishes exactly 3, as the spec requires', w)).toBe('fail');
  });
});

describe('TF-050 — stakeholder summary leaks jargon', () => {
  it('fails every jargon check it actually uses', async () => {
    const jargonSummary = `# Summary

We used Terraform's HCL to write a resource, checked its state, and
will apply the change.
`;
    const w = world({ 'STAKEHOLDER-SUMMARY.md': jargonSummary });
    expect(await statusOf('The summary never names the tool itself', w)).toBe('fail');
    expect(await statusOf("The summary never uses the configuration language's name", w)).toBe('fail');
    expect(await statusOf('The summary never uses the word resource', w)).toBe('fail');
    expect(await statusOf('The summary never uses the word state', w)).toBe('fail');
    expect(await statusOf('The summary never uses the word apply', w)).toBe('fail');
  });
});

describe('TF-050 — answers missing the specific correct vocabulary', () => {
  it('fails each answer-specific check independently', async () => {
    const vagueAnswers = `# Answers

1. It just does.
2. Because it's good practice.
3. It could cause problems.
`;
    const w = world({ 'ANSWERS.md': vagueAnswers });
    expect(await statusOf("Question 1's answer correctly names why state storage is unaffected by sensitive marking", w)).toBe('fail');
    expect(await statusOf("Question 2's answer correctly engages with checksum verification", w)).toBe('fail');
    expect(await statusOf("Question 3's answer correctly names the actual failure mode", w)).toBe('fail');
  });
});

describe('TF-050 — filename-only submission', () => {
  it('fails every check with nothing done', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('Terraform is initialised in the terraform directory', empty)).toBe('fail');
    expect(await statusOf('The written technical answers exist at the lab root', empty)).toBe('fail');
    expect(await statusOf('The stakeholder summary exists at the lab root', empty)).toBe('fail');
  });
});
