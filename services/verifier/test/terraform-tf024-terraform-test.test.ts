/**
 * TF-024 (Automated Testing with terraform test) — TF-EXPANSION-004.
 *
 * The reference `.tftest.hcl` below is genuine: run through the real
 * `terraform test` command (CLI 1.14.6) against this lab's own module —
 * "Success! 5 passed, 0 failed" — and, as a negative control, a
 * deliberately wrong assertion in the same file was confirmed to genuinely
 * fail ("Failure! 3 passed, 2 failed"). This file tests only the *static*
 * grading the verifier actually performs (structure, not execution) — see
 * the lab's own documented limit in its `lab.yaml` header and
 * docs/terraform-expansion/18-task004-verification-coverage.md.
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
  const lab = (await realCatalog()).get('TF-024');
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

/** Genuine test file — reported "Success! 5 passed, 0 failed" via real `terraform test`. */
const REFERENCE_TEST_FILE = `
run "creates_expected_file" {
  command = apply
  variables {
    service_name  = "ledger-api"
    replica_count = 3
  }
  assert {
    condition     = local_file.app_config.filename == "ledger-api.json"
    error_message = "Expected filename to be ledger-api.json"
  }
}

run "output_matches_expected" {
  command = apply
  variables {
    service_name  = "ledger-api"
    replica_count = 3
  }
  assert {
    condition     = output.config_path == "ledger-api.json"
    error_message = "Expected config_path output to match the filename"
  }
}

run "content_records_replica_count" {
  command = apply
  variables {
    service_name  = "ledger-api"
    replica_count = 3
  }
  assert {
    condition     = jsondecode(local_file.app_config.content).replicas == 3
    error_message = "Expected the rendered content to record replica_count"
  }
}

run "rejects_zero_replica_count" {
  command = plan
  variables {
    service_name  = "ledger-api"
    replica_count = 0
  }
  expect_failures = [
    var.replica_count,
  ]
}

run "rejects_empty_service_name" {
  command = plan
  variables {
    service_name  = ""
    replica_count = 3
  }
  expect_failures = [
    var.service_name,
  ]
}
`;

const MAIN_TF = `
variable "service_name" {
  type = string
  validation {
    condition     = length(var.service_name) > 0
    error_message = "service_name must not be empty."
  }
}
variable "replica_count" {
  type = number
  validation {
    condition     = var.replica_count > 0
    error_message = "replica_count must be greater than zero."
  }
}
resource "local_file" "app_config" {
  filename = "\${var.service_name}.json"
  content  = jsonencode({ service = var.service_name, replicas = var.replica_count })
}
output "config_path" {
  value = local_file.app_config.filename
}
`;

/**
 * TF-EXPANSION-005, Priority 4 — genuine `terraform test -json` output
 * (trimmed) from a real run of this exact reference `.tftest.hcl` against
 * this exact `main.tf`, CLI 1.14.6, exit 0, "5 passed, 0 failed."
 */
const REFERENCE_TEST_RESULTS_JSON = [
  '{"@level":"info","@message":"main.tftest.hcl... pass","@testfile":"main.tftest.hcl","type":"test_file","test_file":{"path":"main.tftest.hcl","progress":"complete","status":"pass"}}',
  '{"@level":"info","@message":"Success! 5 passed, 0 failed.","type":"test_summary","test_summary":{"status":"pass","passed":5,"failed":0,"errored":0,"skipped":0}}',
].join('\n');

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'terraform/main.tf': MAIN_TF,
      'terraform/main.tftest.hcl': REFERENCE_TEST_FILE,
      'terraform/test-results.json': REFERENCE_TEST_RESULTS_JSON,
      ...overrides,
    },
  };
}

describe('TF-024 — reference test suite (genuinely run via terraform test)', () => {
  it('passes every static grading check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(9);
  });
});

describe('TF-024 — meaningless always-true assertions do not satisfy the objective', () => {
  it('fails when a positive run exists but its assertion mentions nothing real', async () => {
    const meaningless = REFERENCE_TEST_FILE.replace(
      'condition     = local_file.app_config.filename == "ledger-api.json"',
      'condition     = true',
    );
    expect(
      await statusOf(
        'creates_expected_file: a real apply scenario asserting the written filename',
        world({ 'terraform/main.tftest.hcl': meaningless }),
      ),
    ).toBe('fail');
  });
});

describe('TF-024 — missing scenarios fail', () => {
  it('fails the suite-size check when fewer than five run blocks are declared', async () => {
    const onlyThree = REFERENCE_TEST_FILE.split('\nrun "rejects_zero_replica_count"')[0]!;
    expect(await statusOf('At least five test runs are declared', world({ 'terraform/main.tftest.hcl': onlyThree }))).toBe(
      'fail',
    );
  });

  it('fails a negative run that never declares expect_failures', async () => {
    const noExpectFailures = REFERENCE_TEST_FILE.replace(
      'run "rejects_zero_replica_count" {\n  command = plan\n  variables {\n    service_name  = "ledger-api"\n    replica_count = 0\n  }\n  expect_failures = [\n    var.replica_count,\n  ]\n}',
      'run "rejects_zero_replica_count" {\n  command = plan\n  variables {\n    service_name  = "ledger-api"\n    replica_count = 0\n  }\n}',
    );
    expect(
      await statusOf(
        'rejects_zero_replica_count: a negative, input-validation scenario expecting rejection',
        world({ 'terraform/main.tftest.hcl': noExpectFailures }),
      ),
    ).toBe('fail');
  });

  it('fails when a named run is missing entirely', async () => {
    const missingRun = REFERENCE_TEST_FILE.replace(/run "output_matches_expected" \{[\s\S]*?\n\}\n/, '');
    expect(
      await statusOf('output_matches_expected: a real apply scenario asserting a published output', world({ 'terraform/main.tftest.hcl': missingRun })),
    ).toBe('fail');
  });
});

describe('TF-024 — filename-only / wrong-file submissions', () => {
  it('fails every check when no .tftest.hcl file exists at all', async () => {
    const noTestFile: World = { files: { 'terraform/main.tf': MAIN_TF } };
    expect(await statusOf('At least five test runs are declared', noTestFile)).toBe('fail');
    expect(
      await statusOf('creates_expected_file: a real apply scenario asserting the written filename', noTestFile),
    ).toBe('fail');
  });
});

describe('TF-024 — execution evidence (TF-EXPANSION-005, Priority 4)', () => {
  it('fails when test-results.json was never exported, even with a perfect test file', async () => {
    const w = world();
    delete w.files['terraform/test-results.json'];
    expect(await statusOf('The real terraform test -json output was exported as evidence', w)).toBe('fail');
  });

  it('fails when the exported file is hand-written, not genuine terraform test output', async () => {
    const fake = '{"status": "pass", "passed": 5, "failed": 0}';
    expect(
      await statusOf('The exported file is genuine Terraform test output, not hand-written', world({ 'terraform/test-results.json': fake })),
    ).toBe('fail');
  });

  it('fails when the genuine summary reports a failure', async () => {
    const failingSummary = REFERENCE_TEST_RESULTS_JSON.replace(
      '"test_summary":{"status":"pass","passed":5,"failed":0,"errored":0,"skipped":0}',
      '"test_summary":{"status":"fail","passed":4,"failed":1,"errored":0,"skipped":0}',
    );
    expect(
      await statusOf("Terraform's own summary reports every run passed", world({ 'terraform/test-results.json': failingSummary })),
    ).toBe('fail');
  });
});
