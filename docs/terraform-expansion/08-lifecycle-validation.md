# Lifecycle Validation — TF-EXPANSION-002, Phase 4

## 1. What this closes

`03-gap-analysis.md` §5 item #3 named the gap directly: no handler read a
resource's `lifecycle` block for `prevent_destroy`, `create_before_destroy`,
or `ignore_changes` — the one existing lifecycle-adjacent check,
`terraform_resource_condition`, targets `precondition`/`postcondition`, a
different Terraform feature nested in the same block but meaning something
else entirely. This was the sole remaining blocker for TF-008 once the
`null`-provider question was resolved (`06-verifier-upgrade.md` §5): TF-008
needed no module support and no new provider, only this handler.

## 2. Architecture reused, not invented

`terraform_resource_lifecycle` (`services/verifier/src/handlers/terraform-config.ts`)
is built from exactly the same primitives `terraformResourceCondition` next
to it already uses: `resourceBlock()` to find the right resource,
`findNestedBlock(block, 'lifecycle')` to find its lifecycle block, and
`argumentValue()` to read a setting's raw expression text. All three come
from `services/lab-orchestrator/src/terraform/hcl.ts` — **a real lexer that
builds a block/argument tree, not a regular expression over file text**,
per the task's explicit instruction. The scanner's own documented
guarantees (comments stripped before tokens are built, braces inside quoted
strings and heredocs correctly balanced, whitespace between tokens
collapsed) are what make the "comments containing lifecycle keywords" and
"valid alternative formatting" test cases pass without any special-casing
in the new handler — they were already handled by the architecture this
reuses, which is the point of reusing it rather than writing new text
matching.

## 3. What is supported

```yaml
# Boolean settings
- type: terraform_resource_lifecycle
  dir: terraform
  resource_type: local_file
  name: audit_log
  setting: prevent_destroy        # or create_before_destroy
  expected: true

# ignore_changes — attribute list
- type: terraform_resource_lifecycle
  dir: terraform
  resource_type: null_resource    # or random_pet / random_integer — see 06-verifier-upgrade.md §5
  name: config_watch
  setting: ignore_changes
  attributes: [triggers]

# ignore_changes — the `all` sentinel
- type: terraform_resource_lifecycle
  dir: terraform
  resource_type: null_resource
  name: config_watch
  setting: ignore_changes
  all: true
```

`mode: data` is accepted (default `managed`) for symmetry with
`terraform_resource_condition`, though no lifecycle block is meaningful on
a data source in current Terraform — included for forward compatibility
rather than because any lab needs it today.

## 4. Matching semantics and the edge cases tested

- **Correct resource only.** `resourceBlock()` matches by exact
  `resource_type` + `name` (+ `mode`); a lifecycle rule on a different
  resource of the same type never satisfies a requirement naming another.
  Tested directly: two `random_pet` resources, one with
  `create_before_destroy = true` and one with `= false`, graded
  independently and correctly.
- **No lifecycle block at all** fails cleanly, named as such rather than as
  a missing-setting error — the two are different situations (no block to
  look in, vs. a block that does not set this particular argument) and the
  failure message says which one occurred.
- **Comments and unrelated text never match.** A commented-out resource
  block containing the exact target text, and a second real resource with
  the same setting under a different name, were both tested and correctly
  do not satisfy a requirement naming the actual target resource — proven
  by the lexer dropping comments before block structure is ever built, not
  by any string-exclusion logic in the new handler.
- **Alternative valid formatting** — no spaces around `=`, a different
  brace style (`lifecycle{` vs `lifecycle {`), a trailing same-line
  comment — all grade identically, because `argumentValue()` returns the
  token-level trimmed expression regardless of surrounding whitespace.
- **Multi-line / multi-attribute `ignore_changes`** lists, including a
  trailing comma, are read correctly — the scanner tokenizes across
  newlines inside a list the same way it does inside any other expression.
- **Unresolvable expressions fail closed, never guessed.** `prevent_destroy = var.protect_prod` is not a static `true`/`false` literal — the scanner
  evaluates nothing (documented in `hcl.ts`'s own header), so this is
  reported as "cannot be checked without evaluating the expression" rather
  than treated as `false` (or `true`). A lab that wants this case to be
  gradable must ask for a literal, which is itself a reasonable thing to
  teach: a `lifecycle` setting that depends on an unresolved variable at
  write time is a design smell in real Terraform too.

## 5. What this cannot prove — stated explicitly, per the task's instruction

**Reading configuration proves intent, not runtime behaviour.** A
`lifecycle` block shapes how Terraform *plans* changes; it leaves no trace
in `terraform.tfstate` for a state-based check to confirm it was honoured.
This handler can prove:

- a resource's configuration *asks* for `prevent_destroy = true`.

It cannot prove:

- that a `terraform destroy` against that resource was ever attempted and
  actually refused by Terraform;
- that a replacement of a `create_before_destroy` resource genuinely
  created the new instance before destroying the old one, rather than the
  student simply never triggering a replace at all;
- that an `ignore_changes`-protected attribute was ever actually changed out
  from under Terraform and correctly ignored on a subsequent plan.

TF-008's original design (recovered content, documented in
`02-historical-branch-analysis.md` §2) addressed exactly this limitation by
pairing each lifecycle configuration check with a **state-based**
companion check (`terraform_resource_exists`, proving the resource was
still applied after the configuration change) and task instructions that
ask the student to *exercise* the behaviour themselves (run `terraform destroy` and read the error; change a value and read the plan) as a learning
step, even though the platform cannot grade that exercise directly. This
upgrade's handler slots into that same design; it does not change what
configuration-only verification can and cannot establish.

## 6. Tests

`services/verifier/test/terraform-resource-lifecycle.test.ts` — 12 cases,
one per bullet in §4, plus a dedicated "never leaks configuration text into
a failure" assertion consistent with this platform's PLATFORM-SEC
discipline (failures name the resource and the setting, never the boolean
value found or expected).
