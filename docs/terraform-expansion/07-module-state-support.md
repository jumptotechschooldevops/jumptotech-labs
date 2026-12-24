# Module-Aware Terraform State — TF-EXPANSION-002, Phase 3

## 1. The gap this closes

`02-historical-branch-analysis.md` §4 identified the exact mechanism: Terraform's
own state JSON records which module a resource belongs to (a `module` key on
each resource entry, e.g. `"module.ledger"`), but
`services/verifier/src/sandbox-reader.ts`'s `parseTerraformState()` discarded
that field entirely before this task. A check for `local_file.app_manifest`
matched *any* instance with that type and name, regardless of which module
(or no module) it came from — so a lab asking "did `module.ledger` run?" and
"did `module.accounts` run?" as two separate checks could not actually tell
them apart; either module running alone would satisfy both.

## 2. What changed

`TerraformStateSnapshot['resources']` gained two fields, both additive:

```ts
resources: Array<{
  mode: string;
  type: string;
  name: string;
  module?: string;          // NEW — e.g. "module.ledger" or "module.outer.module.inner"; absent at the root
  provider?: string;
  instanceCount: number;
  instances: Array<{        // NEW — was previously only a count
    indexKey?: string | number;   // the count index or for_each key
    attributes: Record<string, unknown>;
    sensitivePaths?: readonly string[];
  }>;
}>;
```

Nothing existing was removed or renamed. Every pre-upgrade handler
(`terraformOutputEquals`, `terraformStateAbsent`, and `terraformResourceExists`'s
pre-upgrade behaviour) reads only the fields that already existed
(`mode`/`type`/`name`/`instanceCount`), so none of them needed to change to
keep working — confirmed by the full pre-existing terraform test suite (215
tests across both workspaces) staying green throughout this change, with
zero edits to their assertions.

## 3. Matching semantics (the part a lab author needs to know)

- **Root is a value, not an absence.** A root resource's `module` field is
  `undefined`. A root-scoped requirement (no `module` given) matches only
  `undefined`; a module-scoped requirement (`module: module.ledger`) matches
  only that exact string. `undefined` never matches a module string, and a
  module string never matches `undefined`. There is no "match anywhere"
  mode.
- **Module addresses are exact strings, not prefixes.** `module.outer` and
  `module.outer.module.inner` are different addresses; a requirement naming
  one never matches a resource whose actual address is the other. This is
  what makes a genuinely nested module (a module calling a module)
  distinguishable from its own parent.
- **`count`/`for_each` instances need explicit selection once there is more
  than one.** A resource with exactly one applied instance (the overwhelming
  common case — no `count`/`for_each`) needs no `instance_key`. A resource
  with more than one instance and no `instance_key` given is reported as
  **ambiguous** and fails, rather than silently grading whichever instance
  happens to be first in the state file's array — array order is an
  implementation detail of Terraform's own serialization, not something a
  lab should depend on.
- **Two resources sharing a type and a name in different modules are two
  distinct resources, full stop.** `module.ledger.local_file.app_manifest`
  and `module.accounts.local_file.app_manifest` are matched independently;
  satisfying one check about one never satisfies the other's check, and a
  state containing only one of the two fails a requirement naming the other.

## 4. Fixtures — real CLI output, not hand-typed JSON

Per the task's instruction, every state fixture exercising this upgrade was
produced by an actual `terraform init && terraform apply` run (CLI 1.14.6,
the version installed on this development machine; the sandbox image itself
pins 1.9.8 — see `10-verifier-test-report.md` for the live-sandbox run that
confirms 1.9.8 produces the identical shape), against configurations built
specifically to exercise every case the task lists:

```hcl
# Root + count + for_each + two single-level module calls + a third
# redundant call of the same module, to confirm three calls of one module
# are three distinct addresses, not two.
resource "local_file" "root_marker"  { filename = "root-marker.txt"; content = "root" }
resource "local_file" "replica"      { count = 2; filename = "replica-${count.index}.txt"; content = "replica-${count.index}" }
resource "local_file" "service"      { for_each = toset(["ledger","auth"]); filename = "${each.key}-service.txt"; content = each.key }
module "ledger"         { source = "./modules/application"; app_name = "ledger" }
module "accounts"       { source = "./modules/application"; app_name = "accounts"; environment = "staging" }
module "nested_wrapper" { source = "./modules/application"; app_name = "wrapped" }

# A second, separate configuration for genuine nesting (module calling a module):
module "outer" { source = "./modules/outer" }       # modules/outer/main.tf: module "inner" { source = "./modules/inner" }
                                                      # modules/outer/modules/inner/main.tf: resource "local_file" "leaf" { ... }
```

Real `terraform apply` output confirmed the expected addresses exactly,
including Terraform's own address-string rendering (`module.outer.module.inner.local_file.leaf: Creating...`), before any fixture was written into a
test file. The resulting `terraform.tfstate` documents (trimmed of
content-hash noise, kept otherwise identical) are embedded in
`services/verifier/test/terraform-module-aware-state.test.ts`.

## 5. What was tested

`services/verifier/test/terraform-module-aware-state.test.ts` — 12 cases:

- `parseTerraformState` unit-level: module path preserved for module
  resources, absent for root resources, nested path preserved exactly,
  `count`/`for_each` index keys preserved with the right JS type (number vs.
  string).
- `terraform_resource_exists`: root-scoped vs. module-scoped matching,
  `module.ledger` vs. `module.accounts` distinguished, a module-scoped
  requirement for a module that never ran fails even though the same
  type/name exists elsewhere, a root-scoped requirement does not match a
  module-only resource, and a genuinely nested address (`module.outer.module.inner`) is matched exactly while its own parent (`module.outer` alone) is
  not.
- `terraform_resource_attribute_equals`: an attribute graded inside one
  specific module call, the identical check failing when pointed at the
  sibling module; one `count` instance graded without being satisfiable by
  a different instance's value; one `for_each` instance graded by its
  string key; a nested module address graded directly.

Combined with `terraform_resource_attribute_equals`'s own 24-test suite
(which also exercises `module` scoping on its own, independently) and the
live-sandbox run in `10-verifier-test-report.md` (which applies a real
two-module configuration and grades the genuine resulting state), module
addressing is exercised at three independent levels: unit, requirement, and
a real container.

## 6. What this still does not do

- `terraform_state_absent`'s `address` field was **not** extended with
  module scoping in this pass — it continues to match root-only addresses,
  same as before. No existing or planned lab needed a module-scoped destroy
  check in this task's scope, so it was left alone rather than widened
  speculatively.
- Module *source* verification (is the module called from the path a lab
  expects) is a configuration question, not a state one — that's
  `terraform_module_exists`, covered in `06-verifier-upgrade.md` and tested
  in `terraform-module-exists-input.test.ts`, not this file.
