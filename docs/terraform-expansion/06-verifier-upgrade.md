# Terraform Verifier Upgrade — TF-EXPANSION-002

Read `01-current-state-audit.md` through `05-recovery-test-report.md` first;
this document picks up exactly where `03-gap-analysis.md` §5 left off and
implements items #1–#3 of that backlog (generic attribute equality,
module-aware state, a lifecycle handler), plus Phase 5's module-input/exists
checks. Item #4 (null provider) is addressed in `06` §5 below rather than
deferred — see the finding. Item #6 (remote-backend simulation) remains
deferred.

## 1. What shipped, by requirement type

| Requirement type | Family | New / extended | Needs new sandbox capability? |
|---|---|---|---|
| `terraform_resource_attribute_equals` | state | new | No |
| `terraform_resource_exists` | state | extended (optional `module` scoping) | No |
| `terraform_resource_lifecycle` | config | new | No |
| `terraform_module_exists` | config | new | No |
| `terraform_module_input` | config | new | No |
| `terraform_formatted` | — | investigated, **deferred** | **Yes** — see §4 |

All five implemented types follow the existing three-place registration
architecture exactly (`services/lab-orchestrator/src/requirements.ts` schema
+ provider-map entry, a handler in `services/verifier/src/handlers/`, and a
`registry.ts` entry) — confirmed by the fact that omitting any one of the
three fails `tsc --noEmit` with a precise, named error, which is the
"completeness guarantee" `registry.ts`'s own header comment describes. No
new architecture was invented; this upgrade is entirely new content inside
the existing shape.

## 2. `terraform_resource_attribute_equals`

Closes the exact gap `03-gap-analysis.md` §3 and §5 named: neither
`terraform_resource_exists` (presence only) nor `terraform_output_equals`
(outputs only) could grade a resource's own computed attribute directly.

Schema (`services/lab-orchestrator/src/requirements.ts`):

```yaml
- type: terraform_resource_attribute_equals
  dir: terraform
  resource_type: random_integer   # required
  name: service_port              # required
  module: module.ledger           # optional — omitted means root, not "any"
  instance_key: 0                 # optional — required when the resource has >1 instance
  attribute: result                # required, dotted path supported (e.g. triggers.environment_id)
  expected: 8443                  # required — string | number | boolean
```

Handler (`services/verifier/src/handlers/terraform.ts`,
`terraformResourceAttributeEquals`):

- **Exact resource identification** — matched on `resource_type` + `name` +
  `module` (exact, including "no module" as its own value), all three
  required to agree; see `07-module-state-support.md` for the module
  semantics in full.
- **Instance selection** — a resource with exactly one applied instance
  needs no `instance_key`; a resource with more than one (a `count`/`for_each`
  resource) *requires* one, and the check fails as **ambiguous** rather than
  guessing the first instance in array order if it's missing. `instance_key`
  accepts a `count` index as a number or numeral string, or a `for_each` key
  string, matched against what Terraform's own state recorded.
- **Typed comparison** (`attributeMatches()`) — a `boolean`/`number`
  `expected` requires the actual attribute to be that exact type; a `string`
  `expected` is more permissive and also matches the canonical rendering of a
  number or boolean attribute, mirroring the existing rule
  `terraform_output_equals` already applies to outputs. Never a substring or
  regex match.
- **Error handling** — missing resource, resource declared with zero
  instances (never applied), missing attribute, unparseable/absent state,
  and the two ambiguity cases (duplicate address, unresolved instance) each
  produce a distinct, named failure. Malformed *requirement* input (bad
  types, wrong shapes) is rejected by the Zod schema before a handler ever
  runs, consistent with every other requirement type on this platform.
- **No sensitive disclosure** — neither the expected value nor the actual
  value is ever written into a failure's `detail`, matching the PLATFORM-SEC
  rule `terraform_output_equals` already follows. Terraform's own
  `sensitive_attributes` list (parsed from state — see
  `sandbox-reader.ts`'s `parseSensitiveAttributePaths()`) is read as an
  additional, explicit "this one is known-sensitive" signal in the failure
  wording, but the no-disclosure rule applies to *every* attribute, flagged
  or not — the same reasoning `terraform.ts`'s existing header comment gives
  for outputs: the platform cannot know an unmarked value is safe to repeat.

Tests: `services/verifier/test/terraform-resource-attribute-equals.test.ts`
— 24 cases (13 positive, 11 negative), covering every bullet above plus the
"never prints a value" assertion directly.

## 3. State vs. command execution — the limit stated explicitly

Per the task's explicit instruction, stated here once and referenced from
every place that needs it (TF-009's `lab.yaml`, the Phase 2 test file, and
`10-verifier-test-report.md`):

**`terraform.tfstate` is a snapshot of the end result. It is not a log of
the commands that produced it.** A state showing `random_integer.service_port`
with `min: 8000, max: 9000, result: 8443` is consistent with a genuine
`terraform import` — and is *also* consistent, in principle, with any other
sequence of commands that happened to leave Terraform's state in that exact
shape. No check this platform runs, before or after this upgrade, reads a
shell history, a command log, or anything Terraform does not itself persist
to `terraform.tfstate`. `terraform_resource_attribute_equals` proves the
**result**; it does not and cannot prove **how** the result was reached.

What narrows the space of alternative explanations for TF-009 specifically,
and why that is good enough without being formally a proof of command
execution, is covered in `03-gap-analysis.md` §3 (as updated by this task)
and restated in TF-009's own `lab.yaml` header. In short: exact `min`/`max`
grading plus `terraform_resource_literal_absent` (never `8443` in the
resource's own arguments) together make every way to reach this state other
than importing either impossible (hardcoding is blocked) or a wide-range
search that has already been narrowed to nothing by the exact-bounds check.
That is evidentiary narrowing, not proof of execution — a distinction this
document is deliberately explicit about rather than blurring.

## 4. `terraform_formatted` — investigated and deferred

`terraform fmt -check` is the only correct way to answer "is this
configuration canonically formatted" — reimplementing Terraform's own
formatting rules independently would be exactly the kind of brittle,
likely-wrong reimplementation the task warned against ("use actual Terraform
formatting semantics where available").

Running it requires *executing a command inside the student's sandbox*. The
verifier's only mechanism for that is `SandboxPort.inspect()` — "one
allow-listed, read-only inspection question" — and it is **gated per
provider**: `ContainerLabProvider` only permits commands a provider
explicitly lists in its own `inspectionCommands`. Confirmed by reading
`services/lab-orchestrator/src/providers/container/sandbox-provider.ts`
(the inherited default is an empty set) and
`services/lab-orchestrator/src/providers/terraform-provider.ts` (declares no
`inspectionCommands` field at all) — **the Terraform provider accepts zero
inspection commands today**, and its own doc comment names this exact case:
"A provider that declares no inspection commands (Terraform, Docker)
refuses."

**Exact dependency to unblock this, for the next wave:** add
`inspectionCommands: ['terraform']` (or a narrower allow-list) to
`TerraformLabProvider`, and a handler that calls `inspect('terraform', ['fmt', '-check', '-diff=false', <dir>])`. `-check` alone makes `fmt` read-only
(it reports a non-zero exit rather than rewriting files); `-diff=false`
additionally suppresses any file content from appearing in command output,
closing a potential disclosure path consistent with this platform's
no-leaked-content rule. This is a provider capability change — exactly the
kind of thing Phase 5 says to defer rather than push through without its
own review, so it was not implemented here. No sandbox image change is
needed for this one; it only needs the provider's `inspectionCommands` list
widened, since `terraform` is already installed in the image.

## 5. Provider mirror finding (anticipates `03-provider-sandbox-review` in the final report)

Investigated as part of designing a lifecycle lab (TF-008) that would have
reached for `null_resource`. Finding, detailed in full in
`docs/terraform-expansion/03-gap-analysis.md`'s original §5 item #4 context:
**`hashicorp/null` is not actually required.** Every historical use of
`null_resource` in TF-005 (superseded) and TF-008 (lifecycle) is for its
`triggers` map alone — a bag of metadata with no side effect, used purely to
demonstrate `ignore_changes`. `random_pet` and `random_integer` (already
mirrored) carry a structurally identical `keepers` argument for exactly this
purpose. A lifecycle lab teaching `ignore_changes` on `random_pet.keepers`
teaches the identical lesson with zero provider-mirror or Dockerfile change.
This removes what was previously the lead blocker for TF-008's "needs a new
provider" dependency — see `03-gap-analysis.md`'s update and the final
report's §10 for what that leaves as TF-008's only remaining dependency
(none — Phase 4's lifecycle handler was the last piece).
