/**
 * `terraform_module_exists` / `terraform_module_input` — TF-EXPANSION-002,
 * Phase 5.
 *
 * Both are configuration-only reads of a `module` block's own arguments —
 * the same architecture as every other check in `terraform-config.ts` — and
 * needed no new sandbox capability, unlike `terraform_formatted` (deferred;
 * see docs/terraform-expansion/06-verifier-upgrade.md §"Phase 5").
 *
 * Together with the module-aware state addressing from Phase 3
 * (`terraform-module-aware-state.test.ts`), these close the two
 * configuration-side gaps `docs/terraform-expansion/02-historical-branch-analysis.md`
 * identified as blocking TF-007's recovery — see
 * docs/terraform-expansion/06-verifier-upgrade.md for what that leaves
 * remaining.
 */
import { describe, expect, it } from 'vitest';
import { verifyRequirement } from '../src/registry.js';
import { SandboxReader, type SandboxPort } from '../src/sandbox-reader.js';

const DIR = 'terraform';

function config(files: Record<string, string>): SandboxReader {
  const port: SandboxPort = {
    async read(relativePath) {
      const name = relativePath.startsWith(`${DIR}/`) ? relativePath.slice(DIR.length + 1) : null;
      if (name === null || files[name] === undefined) return null;
      const content = files[name];
      return { type: 'file', mode: '644', owner: 'student', group: 'student', sizeBytes: content.length, content };
    },
    async list(dir, opts) {
      if (dir !== DIR) return [];
      return Object.keys(files).filter((n) => !n.includes('/') && (!opts?.suffix || n.endsWith(opts.suffix)));
    },
  };
  return new SandboxReader(port);
}

async function run(requirement: Parameters<typeof verifyRequirement>[0], files: Record<string, string>) {
  return verifyRequirement(requirement, config(files));
}

const MAIN = `
module "ledger" {
  source   = "./modules/application"
  app_name = "ledger"
}

module "accounts" {
  source      = "./modules/application"
  app_name    = "accounts"
  environment = "staging"
}
`;

describe('terraform_module_exists', () => {
  it('passes when the module call exists, with no source requirement', async () => {
    const result = await run({ type: 'terraform_module_exists', dir: DIR, name: 'ledger' }, { 'main.tf': MAIN });
    expect(result.status).toBe('pass');
  });

  it('passes when the call exists and the source matches exactly', async () => {
    const result = await run(
      { type: 'terraform_module_exists', dir: DIR, name: 'ledger', source: './modules/application' },
      { 'main.tf': MAIN },
    );
    expect(result.status).toBe('pass');
  });

  it('fails when the module call does not exist', async () => {
    const result = await run({ type: 'terraform_module_exists', dir: DIR, name: 'billing' }, { 'main.tf': MAIN });
    expect(result.status).toBe('fail');
  });

  it('fails when the call exists but sources from somewhere else', async () => {
    const result = await run(
      { type: 'terraform_module_exists', dir: DIR, name: 'ledger', source: './modules/other' },
      { 'main.tf': MAIN },
    );
    expect(result.status).toBe('fail');
  });

  it('does not match a module block mentioned only in a comment', async () => {
    const commentOnly = `# module "billing" { source = "./modules/application" }\n`;
    const result = await run({ type: 'terraform_module_exists', dir: DIR, name: 'billing' }, { 'main.tf': commentOnly });
    expect(result.status).toBe('fail');
  });
});

describe('terraform_module_input', () => {
  it('passes when the input is present, no value required', async () => {
    const result = await run({ type: 'terraform_module_input', dir: DIR, module: 'ledger', input: 'app_name' }, { 'main.tf': MAIN });
    expect(result.status).toBe('pass');
  });

  it('passes when the input is present with the required literal value', async () => {
    const result = await run(
      { type: 'terraform_module_input', dir: DIR, module: 'accounts', input: 'environment', expected: 'staging' },
      { 'main.tf': MAIN },
    );
    expect(result.status).toBe('pass');
  });

  it('fails when the input is not passed at all — e.g. ledger relies on the module default for environment', async () => {
    const result = await run(
      { type: 'terraform_module_input', dir: DIR, module: 'ledger', input: 'environment' },
      { 'main.tf': MAIN },
    );
    expect(result.status).toBe('fail');
  });

  it('fails when the input is present but carries the wrong value', async () => {
    const result = await run(
      { type: 'terraform_module_input', dir: DIR, module: 'accounts', input: 'environment', expected: 'production' },
      { 'main.tf': MAIN },
    );
    expect(result.status).toBe('fail');
  });

  it('fails when the module call itself does not exist', async () => {
    const result = await run(
      { type: 'terraform_module_input', dir: DIR, module: 'billing', input: 'retention_days' },
      { 'main.tf': MAIN },
    );
    expect(result.status).toBe('fail');
  });

  it('distinguishes two calls of the same module — an input on one never satisfies a check on the other', async () => {
    const ledgerCheck = await run(
      { type: 'terraform_module_input', dir: DIR, module: 'ledger', input: 'environment', expected: 'staging' },
      { 'main.tf': MAIN },
    );
    expect(ledgerCheck.status).toBe('fail'); // ledger has no environment input at all — accounts does
  });
});
