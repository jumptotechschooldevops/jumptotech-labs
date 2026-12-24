/**
 * `terraform_resource_lifecycle` — TF-EXPANSION-002, Phase 4.
 *
 * Reads the real HCL block structure `hcl.ts` builds (a lexer, not a regex
 * over raw text), so the defended properties mirror
 * `terraform-config-requirements.test.ts`:
 *
 *   1. A comment containing a lifecycle keyword, or an unrelated resource
 *      with a matching setting, must never satisfy a requirement about a
 *      different resource.
 *   2. Different valid formatting of the same semantic rule (spacing,
 *      quoting, trailing comments) must grade the same.
 *   3. An expression this scanner cannot resolve statically (a variable
 *      reference, a conditional) must fail closed, never be guessed at as
 *      true or false.
 *
 * See docs/terraform-expansion/08-lifecycle-validation.md for the design and
 * its explicit statement that configuration inspection cannot prove runtime
 * behaviour.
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

describe('terraform_resource_lifecycle — prevent_destroy', () => {
  it('passes when prevent_destroy = true is declared', async () => {
    const main = `
resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "initial"
  lifecycle {
    prevent_destroy = true
  }
}
`;
    const result = await run(
      {
        type: 'terraform_resource_lifecycle', mode: 'managed',
        dir: DIR,
        resource_type: 'local_file',
        name: 'audit_log',
        setting: 'prevent_destroy',
        expected: true,
      },
      { 'main.tf': main },
    );
    expect(result.status).toBe('pass');
  });

  it('fails when there is no lifecycle block at all', async () => {
    const main = `
resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "initial"
}
`;
    const result = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'local_file', name: 'audit_log', setting: 'prevent_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(result.status).toBe('fail');
  });

  it('fails when prevent_destroy is explicitly false but true was required', async () => {
    const main = `
resource "local_file" "audit_log" {
  lifecycle {
    prevent_destroy = false
  }
}
`;
    const result = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'local_file', name: 'audit_log', setting: 'prevent_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(result.status).toBe('fail');
  });

  it('does not match a resource with the same name in a comment, or an unrelated resource with the setting', async () => {
    const main = `
# resource "local_file" "audit_log" { lifecycle { prevent_destroy = true } }  <- a comment, not a block
resource "local_file" "audit_log" {
  filename = "audit.log"
  // no lifecycle block here
}

resource "local_file" "other_file" {
  lifecycle {
    prevent_destroy = true
  }
}
`;
    const result = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'local_file', name: 'audit_log', setting: 'prevent_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(result.status).toBe('fail');
  });

  it('passes with alternative valid formatting (no spaces, trailing comment, different brace style)', async () => {
    const main = `
resource "local_file" "audit_log" {
  filename="audit.log"
  lifecycle{
    prevent_destroy=true # protect the audit trail
  }
}
`;
    const result = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'local_file', name: 'audit_log', setting: 'prevent_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(result.status).toBe('pass');
  });

  it('fails closed on an expression that cannot be resolved statically, rather than guessing', async () => {
    const main = `
variable "protect_prod" {
  type    = bool
  default = true
}
resource "local_file" "audit_log" {
  lifecycle {
    prevent_destroy = var.protect_prod
  }
}
`;
    const result = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'local_file', name: 'audit_log', setting: 'prevent_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(result.status).toBe('fail');
    expect(result.detail).toMatch(/cannot be checked without evaluating/);
  });
});

describe('terraform_resource_lifecycle — create_before_destroy', () => {
  it('passes and distinguishes multiple resources correctly', async () => {
    const main = `
resource "random_pet" "release" {
  lifecycle {
    create_before_destroy = true
  }
}
resource "random_pet" "other" {
  lifecycle {
    create_before_destroy = false
  }
}
`;
    const release = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'random_pet', name: 'release', setting: 'create_before_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(release.status).toBe('pass');

    const other = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'random_pet', name: 'other', setting: 'create_before_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(other.status).toBe('fail');
  });
});

describe('terraform_resource_lifecycle — ignore_changes', () => {
  it('passes when the list mentions the required attribute', async () => {
    const main = `
resource "null_resource" "config_watch" {
  triggers = {
    environment_id = "placeholder"
  }
  lifecycle {
    ignore_changes = [triggers]
  }
}
`;
    const result = await run(
      {
        type: 'terraform_resource_lifecycle', mode: 'managed',
        dir: DIR,
        resource_type: 'null_resource',
        name: 'config_watch',
        setting: 'ignore_changes',
        attributes: ['triggers'],
      },
      { 'main.tf': main },
    );
    expect(result.status).toBe('pass');
  });

  it('fails when the list does not mention the required attribute', async () => {
    const main = `
resource "null_resource" "config_watch" {
  lifecycle {
    ignore_changes = [triggers]
  }
}
`;
    const result = await run(
      {
        type: 'terraform_resource_lifecycle', mode: 'managed',
        dir: DIR,
        resource_type: 'null_resource',
        name: 'config_watch',
        setting: 'ignore_changes',
        attributes: ['tags'],
      },
      { 'main.tf': main },
    );
    expect(result.status).toBe('fail');
  });

  it('supports multiple attributes in the ignore list, with alternative formatting', async () => {
    const main = `
resource "null_resource" "config_watch" {
  lifecycle {
    ignore_changes = [
      triggers,
      metadata,
    ]
  }
}
`;
    const result = await run(
      {
        type: 'terraform_resource_lifecycle', mode: 'managed',
        dir: DIR,
        resource_type: 'null_resource',
        name: 'config_watch',
        setting: 'ignore_changes',
        attributes: ['triggers', 'metadata'],
      },
      { 'main.tf': main },
    );
    expect(result.status).toBe('pass');
  });

  it('supports the ignore_changes = all sentinel', async () => {
    const main = `
resource "null_resource" "config_watch" {
  lifecycle {
    ignore_changes = all
  }
}
`;
    const result = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'null_resource', name: 'config_watch', setting: 'ignore_changes', all: true },
      { 'main.tf': main },
    );
    expect(result.status).toBe('pass');

    // A real attribute list must not satisfy an `all` requirement.
    const mainWithList = `
resource "null_resource" "config_watch" {
  lifecycle {
    ignore_changes = [triggers]
  }
}
`;
    const notAll = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'null_resource', name: 'config_watch', setting: 'ignore_changes', all: true },
      { 'main.tf': mainWithList },
    );
    expect(notAll.status).toBe('fail');
  });
});

describe('terraform_resource_lifecycle — never leaks configuration text into failures', () => {
  it('a failure detail never quotes the student expression verbatim with a secret-shaped literal', async () => {
    const main = `
resource "local_file" "secret_holder" {
  lifecycle {
    prevent_destroy = false
  }
}
`;
    const result = await run(
      { type: 'terraform_resource_lifecycle', mode: 'managed', dir: DIR, resource_type: 'local_file', name: 'secret_holder', setting: 'prevent_destroy', expected: true },
      { 'main.tf': main },
    );
    expect(result.status).toBe('fail');
    // Only structural facts (resource/setting names), never a value.
    expect(result.detail ?? '').not.toMatch(/\btrue\b|\bfalse\b/);
  });
});
