/**
 * Terraform *configuration* requirement handlers.
 *
 * The state handlers next door answer "what did the apply produce". These
 * answer "what does the configuration say", which is a different question and
 * the only one that can settle certain things:
 *
 *   · whether a value was declared as a variable or hardcoded — identical state;
 *   · whether a dependency came from a reference or a pasted literal — identical
 *     state, and the distinction an implicit-dependency lab exists to teach;
 *   · whether a validation rule, a precondition or a `check` block exists at
 *     all — none of which leaves a trace in an applied result.
 *
 * ### These read. They never run.
 *
 * Student configuration is untrusted input, and it is treated as text
 * throughout. The scanner is a lexer over source; the reference extractor is a
 * mode machine over an expression. Nothing here evaluates an expression, calls
 * a function, resolves a variable, follows a module, expands a provisioner,
 * reads a data source or contacts anything. `terraform` is never invoked to
 * inspect source. A hostile configuration is, at worst, text that parses oddly.
 *
 * ### Failures never disclose the answer
 *
 * PLATFORM-SEC applies here as it does to the state handlers: a failure names
 * what was looked for and what was found *structurally* — block names, argument
 * names, the files scanned — and never quotes an expected value or the contents
 * of a student's expression back into a payload the browser renders.
 */
import {
  argumentValue,
  blocksOfType,
  extractReferences,
  findBlock,
  findNestedBlock,
  hasArgument,
  referencesTarget,
  type HclBlock,
  type HclDocument,
  type TerraformReference,
} from '@jumptotech/lab-orchestrator';
import { fail, pass, skip, type HandlerOutcome, type SandboxVerifierHandler } from '../contract.js';
import { ConfigTooLargeError, SandboxCapabilityMissingError, type SandboxReader } from '../sandbox-reader.js';

/**
 * Load the scanned configuration, or skip when the sandbox cannot list files.
 *
 * A provider without the listing capability is a platform gap, not a student
 * mistake, so the check reports `skipped` rather than `fail`.
 */
async function withConfig(
  reader: SandboxReader,
  dir: string,
  use: (config: HclDocument) => HandlerOutcome | Promise<HandlerOutcome>,
): Promise<HandlerOutcome> {
  try {
    return await use(await reader.terraformConfig(dir));
  } catch (error) {
    if (error instanceof SandboxCapabilityMissingError) return skip(error.message);
    // Fails closed: judging the part that was read is how a padded file passed.
    if (error instanceof ConfigTooLargeError) {
      return fail(`${error.message} — keep .tf files under 64 KiB so they can be verified`);
    }
    throw error;
  }
}

/** A short, value-free note about what was scanned, so a failure is actionable. */
async function scanned(reader: SandboxReader, dir: string): Promise<string> {
  try {
    const paths = await reader.terraformConfigPaths(dir);
    if (paths.length === 0) return `no .tf files were found in '${dir}'`;
    return `scanned ${paths.slice(0, 6).join(', ')}`;
  } catch {
    return `scanned '${dir}'`;
  }
}

/**
 * Load the scanned `.tftest.hcl` files, or skip when the sandbox cannot list
 * files. TF-EXPANSION-004 — the test-file counterpart of `withConfig`,
 * reading `.tftest.hcl` files instead of the root `.tf` configuration; see
 * `SandboxReader.terraformTestConfig()`.
 */
async function withTestConfig(
  reader: SandboxReader,
  dir: string,
  use: (config: HclDocument) => HandlerOutcome | Promise<HandlerOutcome>,
): Promise<HandlerOutcome> {
  try {
    return await use(await reader.terraformTestConfig(dir));
  } catch (error) {
    if (error instanceof SandboxCapabilityMissingError) return skip(error.message);
    if (error instanceof ConfigTooLargeError) {
      return fail(`${error.message} — keep .tftest.hcl files under 64 KiB so they can be verified`);
    }
    throw error;
  }
}

/** A short, value-free note about which .tftest.hcl files were scanned. */
async function scannedTests(reader: SandboxReader, dir: string): Promise<string> {
  try {
    const paths = await reader.terraformTestPaths(dir);
    if (paths.length === 0) return `no .tftest.hcl files were found in '${dir}'`;
    return `scanned ${paths.slice(0, 6).join(', ')}`;
  } catch {
    return `scanned '${dir}'`;
  }
}

/** Collapse whitespace so a multi-line type expression compares sensibly. */
const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

const resourceBlock = (config: HclDocument, type: string, name: string, mode: 'managed' | 'data') =>
  findBlock(config, mode === 'data' ? 'data' : 'resource', type, name);

// ============================================================ references

export const terraformOutputReferences: SandboxVerifierHandler<'terraform_output_references'> = {
  type: 'terraform_output_references',
  label: (r) => `output ${r.name} is taken from ${r.reaches.join(', ')}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, async (config) => {
      const block = findBlock(config, 'output', requirement.name);
      if (!block) return fail(`No output '${requirement.name}' is declared`);
      const expression = argumentValue(block, 'value');
      if (expression === null) return fail(`output '${requirement.name}' sets no 'value'`);

      const targets = reachableReferences(config, expression).map((reference) => reference.target);
      const missing = requirement.reaches.filter((wanted) =>
        wanted.endsWith('.') ? !targets.some((t) => t.startsWith(wanted)) : !targets.includes(wanted),
      );
      // What is missing, never what was written: a literal in its place is
      // the student's answer, and quoting it back hands over nothing useful.
      return missing.length === 0
        ? pass()
        : fail(
            `output '${requirement.name}' does not take its value from ${missing
              .map((m) => (m.endsWith('.') ? `a ${m.slice(0, -1)} reference` : m))
              .join(' or ')} — a value typed out is not a reference`,
          );
    });
  },
};

export const terraformResourceReferences: SandboxVerifierHandler<'terraform_resource_references'> = {
  type: 'terraform_resource_references',
  label: (r) => `${r.resource_type}.${r.name} refers to ${r.references}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, async (config) => {
      const block = resourceBlock(config, requirement.resource_type, requirement.name, 'managed');
      if (!block) {
        const declared = blocksOfType(config, 'resource')
          .map((candidate) => candidate.labels.join('.'))
          .filter(Boolean);
        return fail(
          declared.length > 0
            ? `No resource '${requirement.resource_type}.${requirement.name}' is declared — the configuration declares: ${declared.slice(0, 6).join(', ')}`
            : `The configuration declares no resources (${await scanned(reader, requirement.dir)})`,
        );
      }

      const expression = argumentValue(block, requirement.attribute);
      if (expression === null) {
        const present = block.arguments.map((argument) => argument.name);
        return fail(
          present.length > 0
            ? `'${requirement.resource_type}.${requirement.name}' sets no '${requirement.attribute}' argument (it sets: ${present.slice(0, 8).join(', ')})`
            : `'${requirement.resource_type}.${requirement.name}' sets no arguments at all`,
        );
      }

      if (!referencesTargetTransitively(config, expression, requirement.references)) {
        /*
         * The message says what is missing, never what the student wrote. A
         * value pasted where a reference belongs is often the very thing the
         * lab is about, and quoting it back would both leak the artefact and
         * hand over the shape of the answer.
         */
        return fail(
          `'${requirement.attribute}' on ${requirement.resource_type}.${requirement.name} does not refer to ${requirement.references}. A value that merely looks like an address is not a reference — Terraform only creates a dependency when the address appears as an expression, bare or inside \${…}.`,
        );
      }

      if (requirement.referenced_attribute !== undefined) {
        const reached = reachableReferences(config, expression).some(
          (reference) =>
            reference.target === requirement.references &&
            reference.attribute === requirement.referenced_attribute,
        );
        if (!reached) {
          return fail(
            `'${requirement.attribute}' refers to ${requirement.references}, but not to its '${requirement.referenced_attribute}' attribute`,
          );
        }
      }
      return pass();
    });
  },
};

// ======================================================= literals absent

export const terraformResourceLiteralAbsent: SandboxVerifierHandler<'terraform_resource_literal_absent'> = {
  type: 'terraform_resource_literal_absent',
  label: (r) => `${r.resource_type}.${r.name} hard-codes none of the listed values`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, async (config) => {
      const block = resourceBlock(config, requirement.resource_type, requirement.name, 'managed');
      if (!block) {
        return fail(
          `No resource '${requirement.resource_type}.${requirement.name}' is declared (${await scanned(reader, requirement.dir)})`,
        );
      }

      /*
       * Only string tokens are compared, so a comment — in the file or inside
       * a multi-line expression — neither satisfies nor fails this. The
       * message names the argument and leaves the text out: the student can
       * see their own file, and the list is the lab's to state.
       */
      const fold = (text: string) => (requirement.case_sensitive ? text : text.toLowerCase());
      const forbidden = requirement.literals.map(fold);
      const hardCodes = (literals: readonly string[]) =>
        literals.some((literal) => forbidden.some((needle) => fold(literal).includes(needle)));

      const offending = block.arguments.filter((argument) => hardCodes(argument.literals)).map((argument) => argument.name);
      if (offending.length > 0) {
        return fail(
          `${requirement.resource_type}.${requirement.name} still hard-codes a value this lab asks it to take from input, in: ${offending.join(', ')}`,
        );
      }

      if (requirement.through_locals) {
        const localArguments = new Map(
          blocksOfType(config, 'locals').flatMap((locals) => locals.arguments.map((a) => [a.name, a] as const)),
        );
        const reached = new Set(
          block.arguments.flatMap((argument) =>
            reachableReferences(config, argument.value)
              .filter((reference) => reference.kind === 'local')
              .map((reference) => reference.target.slice('local.'.length)),
          ),
        );
        const parked = [...reached].filter((name) => hardCodes(localArguments.get(name)?.literals ?? [])).sort();
        if (parked.length > 0) {
          return fail(
            `${requirement.resource_type}.${requirement.name} reads a value this lab asks it to take from input out of a local that types it in: ${parked.map((n) => `local.${n}`).join(', ')}`,
          );
        }
      }
      return pass();
    });
  },
};

// ============================================================== variables

export const terraformVariableDeclared: SandboxVerifierHandler<'terraform_variable_declared'> = {
  type: 'terraform_variable_declared',
  label: (r) => `A variable named ${r.name} is declared`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, async (config) => {
      const block = findBlock(config, 'variable', requirement.name);
      if (!block) {
        const declared = blocksOfType(config, 'variable')
          .map((candidate) => candidate.labels[0])
          .filter(Boolean);
        return fail(
          declared.length > 0
            ? `No 'variable "${requirement.name}"' block — the configuration declares: ${declared.slice(0, 8).join(', ')}`
            : `The configuration declares no variables (${await scanned(reader, requirement.dir)})`,
        );
      }

      if (requirement.has_default !== undefined) {
        const has = hasArgument(block, 'default');
        if (has !== requirement.has_default) {
          return fail(
            requirement.has_default
              ? `Variable '${requirement.name}' declares no default`
              : `Variable '${requirement.name}' declares a default, but this lab asks for one without`,
          );
        }
      }

      if (requirement.has_sensitive !== undefined) {
        const sensitiveArg = argumentValue(block, 'sensitive');
        const isSensitive = sensitiveArg !== null && sensitiveArg.trim() === 'true';
        if (isSensitive !== requirement.has_sensitive) {
          return fail(
            requirement.has_sensitive
              ? `Variable '${requirement.name}' is not declared sensitive`
              : `Variable '${requirement.name}' is declared sensitive, but this lab asks for one that is not`,
          );
        }
      }

      const declaredType = argumentValue(block, 'type');
      if (requirement.has_type === true && declaredType === null) {
        return fail(`Variable '${requirement.name}' declares no type constraint`);
      }
      if (requirement.type_contains !== undefined) {
        if (declaredType === null) {
          return fail(`Variable '${requirement.name}' declares no type constraint`);
        }
        // Whitespace means nothing inside a type expression: `map(\n object({`
        // and `map(object({` are one type, so both sides lose all of it.
        const bare = (text: string) => text.replace(/\s+/g, '');
        if (!bare(declaredType).includes(bare(requirement.type_contains))) {
          return fail(
            `Variable '${requirement.name}' does not declare the kind of type this lab asks for`,
          );
        }
      }
      return pass();
    });
  },
};

export const terraformVariableValidation: SandboxVerifierHandler<'terraform_variable_validation'> = {
  type: 'terraform_variable_validation',
  label: (r) => `Variable ${r.name} validates its input`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, async (config) => {
      const block = findBlock(config, 'variable', requirement.name);
      if (!block) return fail(`No 'variable "${requirement.name}"' block is declared`);

      const rules = block.blocks.filter((nested) => nested.type === 'validation');
      if (rules.length < requirement.min_rules) {
        return fail(
          `Variable '${requirement.name}' declares ${rules.length} validation block${rules.length === 1 ? '' : 's'}, and this lab asks for at least ${requirement.min_rules}`,
        );
      }
      if (requirement.condition_mentions !== undefined) {
        const conditions = rules.map((rule) => argumentValue(rule, 'condition') ?? '').join(' ');
        const missing = requirement.condition_mentions.filter(
          (wanted) => !mentions(conditions, wanted),
        );
        if (missing.length > 0) {
          return fail(
            `The validation rules on '${requirement.name}' do not use ${missing.join(', ')}`,
          );
        }
      }
      return pass();
    });
  },
};

// ================================================================= locals

export const terraformLocalsDeclared: SandboxVerifierHandler<'terraform_locals_declared'> = {
  type: 'terraform_locals_declared',
  label: (r) => `Local values ${r.names.join(', ')} are defined`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, async (config) => {
      const defined = new Set<string>();
      for (const block of blocksOfType(config, 'locals')) {
        for (const argument of block.arguments) defined.add(argument.name);
      }
      const missing = requirement.names.filter((name) => !defined.has(name));
      if (missing.length === 0) {
        const definitions = localDefinitions(config);
        for (const [name, targets] of Object.entries(requirement.references ?? {})) {
          const expression = definitions.get(name);
          if (expression === undefined || !targets.every((target) => referencesTargetTransitively(config, expression, target))) {
            return fail(`local.${name} is written out rather than composed from the values this lab asks it to use`);
          }
        }
        return pass();
      }
      return fail(
        defined.size > 0
          ? `The locals block does not define ${missing.join(', ')} (it defines: ${[...defined].slice(0, 8).join(', ')})`
          : `The configuration defines no local values (${await scanned(reader, requirement.dir)})`,
      );
    });
  },
};

// ========================================================== data sources

export const terraformDataSourceDeclared: SandboxVerifierHandler<'terraform_data_source_declared'> =
  {
    type: 'terraform_data_source_declared',
    label: (r) => `A data source ${r.data_type}.${r.name} is declared`,
    async run(requirement, reader) {
      return withConfig(reader, requirement.dir, async (config) => {
        if (findBlock(config, 'data', requirement.data_type, requirement.name)) return pass();
        const declared = blocksOfType(config, 'data')
          .map((candidate) => candidate.labels.join('.'))
          .filter(Boolean);
        return fail(
          declared.length > 0
            ? `No 'data "${requirement.data_type}" "${requirement.name}"' block — the configuration declares: ${declared.slice(0, 6).join(', ')}`
            : `The configuration declares no data sources (${await scanned(reader, requirement.dir)})`,
        );
      });
    },
  };

// ========================================================== dependencies

export const terraformResourceDependsOn: SandboxVerifierHandler<'terraform_resource_depends_on'> = {
  type: 'terraform_resource_depends_on',
  label: (r) =>
    r.absent === true
      ? `${r.resource_type}.${r.name} declares no depends_on`
      : `${r.resource_type}.${r.name} declares depends_on`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const block = resourceBlock(config, requirement.resource_type, requirement.name, 'managed');
      if (!block) {
        return fail(`No resource '${requirement.resource_type}.${requirement.name}' is declared`);
      }
      const expression = argumentValue(block, 'depends_on');
      if (requirement.absent === true) {
        return expression === null
          ? pass()
          : fail(
              `'${requirement.resource_type}.${requirement.name}' declares depends_on, but a reference already gives Terraform that dependency`,
            );
      }
      if (expression === null) {
        return fail(
          `'${requirement.resource_type}.${requirement.name}' declares no depends_on. Use it only where a real ordering requirement exists that no reference expresses.`,
        );
      }
      const missing = (requirement.references ?? []).filter(
        (target) => !referencesTarget(expression, target),
      );
      if (missing.length > 0) {
        return fail(
          `The depends_on list on ${requirement.resource_type}.${requirement.name} does not name ${missing.join(', ')}`,
        );
      }
      return pass();
    });
  },
};

// ====================================================== custom conditions

export const terraformResourceCondition: SandboxVerifierHandler<'terraform_resource_condition'> = {
  type: 'terraform_resource_condition',
  label: (r) => `${r.resource_type}.${r.name} declares a ${r.condition}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const block = resourceBlock(
        config,
        requirement.resource_type,
        requirement.name,
        requirement.mode,
      );
      if (!block) {
        const noun = requirement.mode === 'data' ? 'data source' : 'resource';
        return fail(`No ${noun} '${requirement.resource_type}.${requirement.name}' is declared`);
      }
      const lifecycle = findNestedBlock(block, 'lifecycle');
      const conditions = (lifecycle ? lifecycle.blocks : []).filter(
        (nested) => nested.type === requirement.condition,
      );
      if (conditions.length === 0) {
        return fail(
          `'${requirement.resource_type}.${requirement.name}' declares no ${requirement.condition} — custom conditions live inside a lifecycle block`,
        );
      }
      if (requirement.condition_mentions !== undefined) {
        const text = conditions.map((c) => argumentValue(c, 'condition') ?? '').join(' ');
        const missing = requirement.condition_mentions.filter((wanted) => !mentions(text, wanted));
        if (missing.length > 0) {
          return fail(`The ${requirement.condition} does not use ${missing.join(', ')}`);
        }
      }
      return pass();
    });
  },
};

/**
 * `terraform_resource_lifecycle` — TF-EXPANSION-002, Phase 4.
 *
 * Reads a resource's `lifecycle` block the same way `terraformResourceCondition`
 * reads one above it: via the real block/argument structure `hcl.ts` builds
 * (a lexer, not a regex over file text), so a comment that happens to contain
 * the word `prevent_destroy`, an unrelated resource with the same setting, or
 * a lifecycle rule written with different spacing all resolve correctly —
 * see `docs/terraform-expansion/08-lifecycle-validation.md` for the specific
 * cases this was tested against.
 *
 * ## What this cannot prove
 *
 * This reads configuration only. It can prove a resource's `lifecycle` block
 * *asks* for `prevent_destroy`, `create_before_destroy`, or a particular
 * `ignore_changes` list; it cannot prove Terraform *enforced* that request at
 * runtime — that a `terraform destroy` was actually refused, that a replace
 * actually created the new instance before destroying the old one. None of
 * that leaves a trace in `terraform.tfstate` for a state-based check to read,
 * which is exactly why this lives in the configuration family rather than
 * the state one. See docs/terraform-expansion/08-lifecycle-validation.md.
 */
export const terraformResourceLifecycle: SandboxVerifierHandler<'terraform_resource_lifecycle'> = {
  type: 'terraform_resource_lifecycle',
  label: (r) => `${r.resource_type}.${r.name}'s lifecycle sets ${r.setting}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const block = resourceBlock(config, requirement.resource_type, requirement.name, requirement.mode);
      if (!block) {
        const noun = requirement.mode === 'data' ? 'data source' : 'resource';
        return fail(`No ${noun} '${requirement.resource_type}.${requirement.name}' is declared`);
      }

      const lifecycle = findNestedBlock(block, 'lifecycle');
      if (!lifecycle) {
        return fail(`'${requirement.resource_type}.${requirement.name}' declares no lifecycle block`);
      }

      const expression = argumentValue(lifecycle, requirement.setting);
      if (expression === null) {
        return fail(
          `The lifecycle block on '${requirement.resource_type}.${requirement.name}' does not set ${requirement.setting}`,
        );
      }

      if (requirement.setting === 'ignore_changes') {
        if (requirement.all === true) {
          return expression === 'all'
            ? pass()
            : fail(
                `ignore_changes on '${requirement.resource_type}.${requirement.name}' is not the literal 'all'`,
              );
        }
        const missing = (requirement.attributes ?? []).filter((attribute) => !mentions(expression, attribute));
        if (missing.length > 0) {
          return fail(
            `ignore_changes on '${requirement.resource_type}.${requirement.name}' does not list ${missing.join(', ')}`,
          );
        }
        return pass();
      }

      // prevent_destroy / create_before_destroy — a static boolean only.
      // This scanner evaluates nothing (see hcl.ts), so `var.x`, `local.y`, or
      // a conditional expression here is unresolvable, not false.
      const normalized = expression.trim();
      if (normalized !== 'true' && normalized !== 'false') {
        return fail(
          `${requirement.setting} on '${requirement.resource_type}.${requirement.name}' is not a literal true/false, so it cannot be checked without evaluating the expression — which this platform does not do`,
        );
      }
      const actual = normalized === 'true';
      if (actual !== requirement.expected) {
        return fail(`${requirement.setting} on '${requirement.resource_type}.${requirement.name}' is not set to the required value`);
      }
      return pass();
    });
  },
};

// ============================================================== modules

/**
 * `terraform_module_exists` — TF-EXPANSION-002, Phase 5.
 *
 * A `module "name" { source = ... }` block is declared, optionally with a
 * required `source`. Configuration-only, like every check in this file:
 * whether a module was genuinely called or its body copy-pasted inline is
 * identical in state, so this reads the `module` block directly.
 */
export const terraformModuleExists: SandboxVerifierHandler<'terraform_module_exists'> = {
  type: 'terraform_module_exists',
  label: (r) => `module "${r.name}" is called${r.source ? ` from ${r.source}` : ''}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const block = findBlock(config, 'module', requirement.name);
      if (!block) {
        const declared = blocksOfType(config, 'module')
          .map((candidate) => candidate.labels[0])
          .filter((label): label is string => Boolean(label));
        return fail(
          declared.length > 0
            ? `No 'module \"${requirement.name}\"' block — the configuration calls: ${declared.slice(0, 6).join(', ')}`
            : `The configuration calls no modules`,
        );
      }
      if (requirement.source !== undefined) {
        const sourceArgument = block.arguments.find((argument) => argument.name === 'source');
        const sourceLiteral = sourceArgument?.literals.length === 1 ? sourceArgument.literals[0] : undefined;
        if (sourceLiteral !== requirement.source) {
          return fail(`module "${requirement.name}" does not source from the required path`);
        }
      }
      return pass();
    });
  },
};

/**
 * `terraform_module_input` — TF-EXPANSION-002, Phase 5.
 *
 * A module call passes a given input argument, optionally requiring a
 * specific value. Reads the call's own arguments; never resolves what the
 * module itself does with the value.
 */
export const terraformModuleInput: SandboxVerifierHandler<'terraform_module_input'> = {
  type: 'terraform_module_input',
  label: (r) => `module "${r.module}" is given ${r.input}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const block = findBlock(config, 'module', requirement.module);
      if (!block) {
        return fail(`No 'module "${requirement.module}"' block is declared`);
      }
      const argument = block.arguments.find((candidate) => candidate.name === requirement.input);
      if (!argument) {
        const given = block.arguments.map((candidate) => candidate.name).filter((name) => name !== 'source');
        return fail(
          given.length > 0
            ? `module "${requirement.module}" passes ${given.join(', ')}, but not ${requirement.input}`
            : `module "${requirement.module}" passes no inputs`,
        );
      }
      if (requirement.expected === undefined) return pass();

      const matches =
        typeof requirement.expected === 'string'
          ? argument.literals.length === 1 && argument.literals[0] === requirement.expected
          : argument.value.trim() === String(requirement.expected);
      if (!matches) {
        return fail(`module "${requirement.module}"'s ${requirement.input} does not carry the required value`);
      }
      return pass();
    });
  },
};

// ============================================================== terraform / provider requirements

/**
 * `terraform_required_version_declared` — TF-EXPANSION-004, for TF-021.
 *
 * Reads the root `terraform { }` block's own `required_version` argument.
 * There is exactly one such block per configuration by Terraform's own
 * rules, so `findBlock(config, 'terraform')` (no labels) is unambiguous.
 */
export const terraformRequiredVersionDeclared: SandboxVerifierHandler<'terraform_required_version_declared'> = {
  type: 'terraform_required_version_declared',
  label: () => `The terraform block declares the required version`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const block = findBlock(config, 'terraform');
      if (!block) {
        return fail(`The configuration declares no 'terraform' block`);
      }
      const argument = block.arguments.find((candidate) => candidate.name === 'required_version');
      if (!argument) {
        return fail(`The 'terraform' block declares no required_version`);
      }
      const literal = argument.literals[0] ?? argument.value;
      if (!literal.includes(requirement.contains)) {
        return fail(`required_version does not declare the constraint this lab asks for`);
      }
      return pass();
    });
  },
};

/**
 * `terraform_provider_requirement` — TF-EXPANSION-004, for TF-021.
 *
 * `required_providers` is itself a nested block inside `terraform { }`; each
 * provider inside it is an *argument* whose value is an object literal
 * (`local = { source = "...", version = "..." }`), so its `source`/`version`
 * come back as the argument's string literals, in the order they were
 * written — reused the same way `terraform_module_input` already reads a
 * module call's own arguments.
 */
export const terraformProviderRequirement: SandboxVerifierHandler<'terraform_provider_requirement'> = {
  type: 'terraform_provider_requirement',
  label: (r) => `required_providers declares ${r.provider}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const terraformBlock = findBlock(config, 'terraform');
      if (!terraformBlock) {
        return fail(`The configuration declares no 'terraform' block`);
      }
      const requiredProviders = findNestedBlock(terraformBlock, 'required_providers');
      if (!requiredProviders) {
        return fail(`The 'terraform' block declares no required_providers`);
      }
      const argument = requiredProviders.arguments.find((candidate) => candidate.name === requirement.provider);
      if (!argument) {
        const declared = requiredProviders.arguments.map((a) => a.name);
        return fail(
          declared.length > 0
            ? `required_providers declares ${declared.join(', ')}, but not ${requirement.provider}`
            : `required_providers declares no providers`,
        );
      }
      // Written as `{ source = "...", version = "..." }` — both string
      // literals are read off the argument in source order; neither
      // key's own position is assumed, so either order of writing them is
      // accepted.
      const text = argument.value;
      const sourceMatch = /source\s*=\s*/.test(text);
      if (requirement.source !== undefined) {
        const found = argument.literals.find((literal) => literal === requirement.source);
        if (!sourceMatch || !found) {
          return fail(`${requirement.provider}'s required_providers entry does not declare the expected source`);
        }
      }
      if (requirement.version_contains !== undefined) {
        const matches = argument.literals.some((literal) => literal.includes(requirement.version_contains!));
        if (!matches) {
          return fail(`${requirement.provider}'s required_providers entry does not declare the expected version constraint`);
        }
      }
      return pass();
    });
  },
};

/**
 * `terraform_moved_declared` — TF-EXPANSION-004, for TF-022.
 *
 * A `moved { from = ...; to = ... }` block naming the given addresses.
 * `from`/`to` are bare references, never quoted strings, so they are
 * compared as trimmed source text — consistent with how
 * `terraform_resource_depends_on` already reads a bare-reference argument.
 * Multiple `moved` blocks are expected (one per relocated resource), so
 * every one is checked rather than only the first.
 */
export const terraformMovedDeclared: SandboxVerifierHandler<'terraform_moved_declared'> = {
  type: 'terraform_moved_declared',
  label: (r) => `A moved block relocates ${r.from} to ${r.to}`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, (config) => {
      const movedBlocks = blocksOfType(config, 'moved');
      if (movedBlocks.length === 0) {
        return fail(`The configuration declares no moved blocks`);
      }
      const match = movedBlocks.some((block) => {
        const from = argumentValue(block, 'from')?.trim();
        const to = argumentValue(block, 'to')?.trim();
        return from === requirement.from && to === requirement.to;
      });
      if (!match) {
        return fail(`No moved block relocates ${requirement.from} to ${requirement.to}`);
      }
      return pass();
    });
  },
};

export const terraformCheckDeclared: SandboxVerifierHandler<'terraform_check_declared'> = {
  type: 'terraform_check_declared',
  label: (r) => `A check block named ${r.name} is declared`,
  async run(requirement, reader) {
    return withConfig(reader, requirement.dir, async (config) => {
      const block = findBlock(config, 'check', requirement.name);
      if (!block) {
        const declared = blocksOfType(config, 'check')
          .map((candidate) => candidate.labels[0])
          .filter(Boolean);
        return fail(
          declared.length > 0
            ? `No 'check "${requirement.name}"' block — the configuration declares: ${declared.slice(0, 6).join(', ')}`
            : `The configuration declares no check blocks (${await scanned(reader, requirement.dir)})`,
        );
      }
      const assertions = block.blocks.filter((nested) => nested.type === 'assert');
      if (assertions.length < requirement.min_assertions) {
        return fail(
          `check '${requirement.name}' declares ${assertions.length} assert block${assertions.length === 1 ? '' : 's'}, and this lab asks for at least ${requirement.min_assertions}`,
        );
      }
      if (requirement.condition_mentions !== undefined) {
        const text = assertions.map((a) => argumentValue(a, 'condition') ?? '').join(' ');
        const missing = requirement.condition_mentions.filter((wanted) => !mentions(text, wanted));
        if (missing.length > 0) {
          return fail(`check '${requirement.name}' asserts nothing about ${missing.join(', ')}`);
        }
      }
      return pass();
    });
  },
};

// ============================================================== terraform test

/**
 * `terraform_test_suite_declared` — TF-EXPANSION-004, for TF-024.
 *
 * Counts `run` blocks across every `.tftest.hcl` file in `dir` — the
 * minimum-scenario-count half of this lab's grading. See
 * `terraform_test_run_declared` for the per-scenario half.
 */
export const terraformTestSuiteDeclared: SandboxVerifierHandler<'terraform_test_suite_declared'> = {
  type: 'terraform_test_suite_declared',
  label: (r) => `At least ${r.min_run_blocks} test run${r.min_run_blocks === 1 ? '' : 's'} are declared`,
  async run(requirement, reader) {
    return withTestConfig(reader, requirement.dir, async (config) => {
      const runs = blocksOfType(config, 'run');
      if (runs.length < requirement.min_run_blocks) {
        return fail(
          `${runs.length} run block${runs.length === 1 ? '' : 's'} found (${await scannedTests(reader, requirement.dir)}), and this lab asks for at least ${requirement.min_run_blocks}`,
        );
      }
      return pass();
    });
  },
};

/**
 * `terraform_test_run_declared` — TF-EXPANSION-004, for TF-024.
 *
 * One `run` block, by its own label, inside a `.tftest.hcl` file. The same
 * anti-always-true discipline `terraform_check_declared` already applies to
 * `check` blocks, applied here to `assert` blocks inside a test run:
 * `condition_mentions` requires the condition to actually reference
 * something real, so `condition = true` cannot satisfy a lab that asks for
 * a meaningful assertion.
 */
export const terraformTestRunDeclared: SandboxVerifierHandler<'terraform_test_run_declared'> = {
  type: 'terraform_test_run_declared',
  label: (r) => `The "${r.name}" test run is declared`,
  async run(requirement, reader) {
    return withTestConfig(reader, requirement.dir, async (config) => {
      const block = findBlock(config, 'run', requirement.name);
      if (!block) {
        const declared = blocksOfType(config, 'run')
          .map((candidate) => candidate.labels[0])
          .filter(Boolean);
        return fail(
          declared.length > 0
            ? `No 'run "${requirement.name}"' block — the test file declares: ${declared.slice(0, 6).join(', ')}`
            : `No run blocks were declared (${await scannedTests(reader, requirement.dir)})`,
        );
      }

      if (requirement.command !== undefined) {
        const declaredCommand = argumentValue(block, 'command')?.trim();
        if (declaredCommand !== requirement.command) {
          return fail(`run "${requirement.name}" does not use command = ${requirement.command}`);
        }
      }

      if (requirement.expect_failures === true && !hasArgument(block, 'expect_failures')) {
        return fail(`run "${requirement.name}" declares no expect_failures — this scenario is meant to prove a rejection, not a success`);
      }

      const assertions = block.blocks.filter((nested) => nested.type === 'assert');
      if (assertions.length < requirement.min_assertions) {
        return fail(
          `run "${requirement.name}" declares ${assertions.length} assert block${assertions.length === 1 ? '' : 's'}, and this lab asks for at least ${requirement.min_assertions}`,
        );
      }
      if (requirement.condition_mentions !== undefined) {
        const text = assertions.map((a) => argumentValue(a, 'condition') ?? '').join(' ');
        const missing = requirement.condition_mentions.filter((wanted) => !mentions(text, wanted));
        if (missing.length > 0) {
          return fail(`run "${requirement.name}" asserts nothing about ${missing.join(', ')}`);
        }
      }
      return pass();
    });
  },
};


/**
 * Local values, by name, gathered from every `locals` block.
 *
 * Terraform allows more than one, and a configuration split across files
 * usually has them in different places.
 */
function localDefinitions(config: HclDocument): Map<string, string> {
  const locals = new Map<string, string>();
  for (const block of blocksOfType(config, 'locals')) {
    for (const argument of block.arguments) locals.set(argument.name, argument.value);
  }
  return locals;
}

/** How far a chain of locals is followed before giving up. */
const MAX_LOCAL_DEPTH = 8;

/**
 * Every reference an expression reaches, following local values.
 *
 * A local is a named expression, so
 *
 * ```hcl
 *   locals  { digest = local_file.config.content_sha256 }
 *   resource "local_file" "record" { content = local.digest }
 * ```
 *
 * makes `record` depend on `config` exactly as a direct reference would —
 * Terraform draws the same edge. Refusing to follow the indirection would fail
 * a student for factoring their configuration, which is the opposite of what a
 * dependency lab should reward.
 *
 * Bounded and cycle-guarded: a configuration where two locals refer to each
 * other is invalid Terraform, but it must not hang the verifier.
 */
function reachableReferences(config: HclDocument, expression: string): TerraformReference[] {
  const locals = localDefinitions(config);
  const seen = new Set<string>();
  const collected: TerraformReference[] = [];
  const walk = (text: string, depth: number): void => {
    if (depth > MAX_LOCAL_DEPTH) return;
    for (const reference of extractReferences(text)) {
      if (seen.has(reference.address)) continue;
      seen.add(reference.address);
      collected.push(reference);
      if (reference.kind === 'local') {
        const name = reference.target.slice('local.'.length);
        const definition = locals.get(name);
        if (definition !== undefined) walk(definition, depth + 1);
      }
    }
  };
  walk(expression, 0);
  return collected;
}

function referencesTargetThroughLocals(
  config: HclDocument,
  expression: string,
  target: string,
): boolean {
  return reachableReferences(config, expression).some((r) => r.target === target);
}

/** Direct first — the common case — then through locals. */
function referencesTargetTransitively(
  config: HclDocument,
  expression: string,
  target: string,
): boolean {
  return (
    referencesTarget(expression, target) ||
    referencesTargetThroughLocals(config, expression, target)
  );
}

/**
 * Does an expression use this identifier or function?
 *
 * Word-boundaried and built from an escaped literal, so a lab's identifier can
 * never behave as a pattern, and `len` does not match `length`.
 */
function mentions(expression: string, identifier: string): boolean {
  const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9_])${escaped}([^A-Za-z0-9_]|$)`).test(expression);
}

export type { HclBlock };
