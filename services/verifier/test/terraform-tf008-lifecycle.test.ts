/**
 * TF-008 (Resource Lifecycle Rules) — implemented in TF-EXPANSION-003 on top
 * of the `terraform_resource_lifecycle` handler TF-EXPANSION-002 shipped.
 *
 * The positive fixture is genuine: produced by a real
 * `terraform init && terraform apply` (CLI 1.14.6) against this lab's own
 * reference solution. The runtime behaviour of all three lifecycle rules
 * (a destroy genuinely refused, a replace genuinely create-before-destroy,
 * a drift genuinely ignored) was separately verified by hand against real
 * `terraform plan`/`destroy`/`apply` runs — see
 * docs/terraform-expansion/12-tf008-lifecycle-lab.md §"Runtime
 * verification" for those transcripts. This file tests the *static
 * configuration* grading only, which is what the automated verifier can
 * check — consistent with the lab's own stated limit that configuration
 * inspection does not prove runtime behaviour.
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
  const lab = (await realCatalog()).get('TF-008');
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

const REFERENCE_MAIN = `
variable "drill_marker" {
  type        = string
  description = "Value the incident-drill process rewrites on this environment's watcher."
  default     = "scheduled"
}

resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "audit trail opened for the compliance environment\\n"

  lifecycle {
    prevent_destroy = true
  }
}

resource "random_pet" "release" {
  length    = 2
  separator = "-"

  lifecycle {
    create_before_destroy = true
  }
}

resource "random_pet" "incident_watcher" {
  length = 1
  keepers = {
    drill_marker = var.drill_marker
  }

  lifecycle {
    ignore_changes = [keepers]
  }
}
`;

/** Genuine state from `terraform init && terraform apply` against the reference solution above (CLI 1.14.6). */
const REFERENCE_STATE = JSON.stringify({
  version: 4,
  terraform_version: '1.14.6',
  serial: 3,
  lineage: '385ce5bd-c33e-7498-bd9e-4346111f6bd6',
  outputs: {},
  resources: [
    {
      mode: 'managed',
      type: 'local_file',
      name: 'audit_log',
      provider: 'provider["registry.terraform.io/hashicorp/local"]',
      instances: [{ schema_version: 0, attributes: { content: 'audit trail opened for the compliance environment\n', filename: 'audit.log' } }],
    },
    {
      mode: 'managed',
      type: 'random_pet',
      name: 'incident_watcher',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { id: 'snake', keepers: { drill_marker: 'scheduled' }, length: 1, separator: '-' } }],
    },
    {
      mode: 'managed',
      type: 'random_pet',
      name: 'release',
      provider: 'provider["registry.terraform.io/hashicorp/random"]',
      instances: [{ schema_version: 0, attributes: { id: 'meet-flounder', keepers: null, length: 2, separator: '-' }, create_before_destroy: true }],
    },
  ],
});

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      ...INIT,
      'terraform/terraform.tfstate': REFERENCE_STATE,
      'terraform/main.tf': REFERENCE_MAIN,
      'terraform/audit.log': 'audit trail opened for the compliance environment\n',
      ...overrides,
    },
    dirs: INIT_DIRS,
  };
}

describe('TF-008 — reference solution', () => {
  it('passes every check against the genuine applied state', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(9);
  });
});

describe('TF-008 — incorrect lifecycle configuration fails', () => {
  it('prevent_destroy = false fails', async () => {
    const bad = REFERENCE_MAIN.replace(
      'resource "local_file" "audit_log" {\n  filename = "audit.log"\n  content  = "audit trail opened for the compliance environment\\n"\n\n  lifecycle {\n    prevent_destroy = true\n  }\n}',
      'resource "local_file" "audit_log" {\n  filename = "audit.log"\n  content  = "audit trail opened for the compliance environment\\n"\n\n  lifecycle {\n    prevent_destroy = false\n  }\n}',
    );
    expect(await statusOf('The audit log is protected from destruction', world({ 'terraform/main.tf': bad }))).toBe(
      'fail',
    );
  });

  it('a missing lifecycle block entirely fails', async () => {
    const noLifecycle = `
resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "audit trail opened for the compliance environment\\n"
}
resource "random_pet" "release" {
  length    = 2
  separator = "-"
}
resource "random_pet" "incident_watcher" {
  length = 1
}
`;
    const w = world({ 'terraform/main.tf': noLifecycle });
    expect(await statusOf('The audit log is protected from destruction', w)).toBe('fail');
    expect(await statusOf('The release identifier is replaced without a gap', w)).toBe('fail');
    expect(await statusOf('The incident watcher ignores changes to its keepers', w)).toBe('fail');
  });
});

describe('TF-008 — lifecycle keywords in comments do not pass', () => {
  it('a commented-out lifecycle block on the real resource still fails', async () => {
    const commentedOut = REFERENCE_MAIN.replace(
      'lifecycle {\n    prevent_destroy = true\n  }',
      '# lifecycle { prevent_destroy = true }  -- not a real block, just a note',
    );
    expect(
      await statusOf('The audit log is protected from destruction', world({ 'terraform/main.tf': commentedOut })),
    ).toBe('fail');
  });
});

describe('TF-008 — lifecycle settings on unrelated resources fail', () => {
  it('prevent_destroy on a different resource does not satisfy the audit_log requirement', async () => {
    const wrongResource = `
resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "audit trail opened for the compliance environment\\n"
}
resource "local_file" "decoy" {
  filename = "decoy.txt"
  content  = "irrelevant"
  lifecycle {
    prevent_destroy = true
  }
}
resource "random_pet" "release" {
  length    = 2
  separator = "-"
  lifecycle {
    create_before_destroy = true
  }
}
resource "random_pet" "incident_watcher" {
  length = 1
  keepers = { drill_marker = "scheduled" }
  lifecycle {
    ignore_changes = [keepers]
  }
}
`;
    expect(
      await statusOf('The audit log is protected from destruction', world({ 'terraform/main.tf': wrongResource })),
    ).toBe('fail');
  });
});

describe('TF-008 — broad ignore_changes = all does not satisfy a task requiring specific attributes', () => {
  it('ignore_changes = all fails the attributes-based requirement', async () => {
    const broadIgnore = REFERENCE_MAIN.replace('ignore_changes = [keepers]', 'ignore_changes = all');
    expect(
      await statusOf('The incident watcher ignores changes to its keepers', world({ 'terraform/main.tf': broadIgnore })),
    ).toBe('fail');
  });
});

describe('TF-008 — missing resources and incomplete submissions', () => {
  it('a missing resource fails both its lifecycle check and its presence check', async () => {
    const missingRelease = `
resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "audit trail opened for the compliance environment\\n"
  lifecycle {
    prevent_destroy = true
  }
}
resource "random_pet" "incident_watcher" {
  length = 1
  keepers = { drill_marker = "scheduled" }
  lifecycle {
    ignore_changes = [keepers]
  }
}
`;
    const stateWithoutRelease = JSON.stringify({
      version: 4,
      terraform_version: '1.14.6',
      serial: 1,
      lineage: 'x',
      outputs: {},
      resources: [
        {
          mode: 'managed',
          type: 'local_file',
          name: 'audit_log',
          provider: 'provider["registry.terraform.io/hashicorp/local"]',
          instances: [{ schema_version: 0, attributes: { content: 'audit trail opened for the compliance environment\n', filename: 'audit.log' } }],
        },
      ],
    });
    const w = world({ 'terraform/main.tf': missingRelease, 'terraform/terraform.tfstate': stateWithoutRelease });
    expect(await statusOf('The release identifier is replaced without a gap', w)).toBe('fail');
    expect(await statusOf('The release identifier is still managed', w)).toBe('fail');
  });

  it('filename-only submission (audit.log written by hand, nothing applied) fails every state- and config-based check', async () => {
    const filenameOnly: World = { files: { 'terraform/audit.log': 'audit trail opened for the compliance environment\n' } };
    expect(await statusOf('Terraform is initialised in the terraform directory', filenameOnly)).toBe('fail');
    expect(await statusOf('The audit log is protected from destruction', filenameOnly)).toBe('fail');
    expect(await statusOf('The audit log is still managed', filenameOnly)).toBe('fail');
    // The one check this cheat can satisfy was never the discriminator.
    expect(await statusOf('audit.log still exists', filenameOnly)).toBe('pass');
  });
});
