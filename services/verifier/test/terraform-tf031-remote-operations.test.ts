/**
 * TF-031 (HCP Terraform and Remote Operations: Concepts) — TF-EXPANSION-005,
 * Priority 1.
 *
 * This lab never runs Terraform — every check is a static read of a
 * written analysis file and a syntactically correct, never-initialized
 * `cloud` block example. No live-sandbox test applies here beyond
 * confirming the files are readable as plain text, which the fixture
 * harness below already exercises the same way every other lab's does.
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
  const lab = (await realCatalog()).get('TF-031');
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

const REFERENCE_ANALYSIS = `# Analysis

## State storage and locking
A remote-execution platform stores state centrally and locks it for the
duration of a run, so two people cannot apply at the same time. Locally,
each person's state file is only as current as their last pull, and
nothing stops two laptops from applying against stale copies.

## Trigger model
A VCS-driven run is triggered by a merged change landing in version
control, not by someone typing terraform apply from their own machine.
That moves "who can apply" from "whoever has the CLI and credentials" to
"whoever can merge a reviewed change."

## Policy checks
A Sentinel or OPA policy check runs before the apply is allowed to
proceed, rejecting a plan that violates an organizational rule. A local
workflow has no equivalent gate; a developer's own apply has nothing
enforcing anything beyond what the configuration itself expresses.

## One real risk this removes
State going out of sync between two people's laptops, where one applies
against an outdated copy and silently reverts the other's change, is a
concrete failure mode a centrally stored, locked remote state removes.
`;

const REFERENCE_CLOUD_BLOCK = `# Example only - never initialized in this sandbox.
terraform {
  cloud {
    organization = "platform-team"

    workspaces {
      name = "network-prod"
    }
  }
}
`;

function world(overrides: Partial<Record<string, string>> = {}): World {
  return {
    files: {
      'ANALYSIS.md': REFERENCE_ANALYSIS,
      'terraform/cloud-block-example.tf': REFERENCE_CLOUD_BLOCK,
      ...overrides,
    },
  };
}

describe('TF-031 — reference analysis and cloud block', () => {
  it('passes every check', async () => {
    const checks = await checksFor(world());
    const failed = checks.filter((c) => c.status !== 'pass');
    expect(failed.map((c) => ({ label: c.label, detail: c.detail }))).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(10);
  });
});

describe('TF-031 — incomplete analysis', () => {
  it('fails when a required section heading is missing', async () => {
    const missingSection = REFERENCE_ANALYSIS.replace('## Policy checks', '## Something else');
    expect(await statusOf('The analysis addresses policy-as-code enforcement', world({ 'ANALYSIS.md': missingSection }))).toBe(
      'fail',
    );
  });

  it('fails placeholder text', async () => {
    const placeholder = 'Lorem ipsum dolor sit amet. ## State storage and locking ## Trigger model ## Policy checks ## One real risk this removes';
    expect(await statusOf('The analysis is genuinely written, not placeholder text', world({ 'ANALYSIS.md': placeholder }))).toBe(
      'fail',
    );
  });
});

describe('TF-031 — incorrect cloud block syntax', () => {
  it('fails when the workspace name is wrong', async () => {
    const wrongName = REFERENCE_CLOUD_BLOCK.replace('network-prod', 'something-else');
    expect(
      await statusOf('The workspace is named network-prod, as asked', world({ 'terraform/cloud-block-example.tf': wrongName })),
    ).toBe('fail');
  });

  it('fails when there is no nested workspaces block', async () => {
    const flat = `terraform {\n  cloud {\n    organization = "platform-team"\n  }\n}\n`;
    expect(
      await statusOf('The cloud block has a nested workspaces block', world({ 'terraform/cloud-block-example.tf': flat })),
    ).toBe('fail');
  });
});

describe('TF-031 — filename-only submission', () => {
  it('fails every check with nothing written', async () => {
    const empty: World = { files: {} };
    expect(await statusOf('The written analysis exists at the lab root', empty)).toBe('fail');
    expect(await statusOf('The cloud block example file exists', empty)).toBe('fail');
  });
});
