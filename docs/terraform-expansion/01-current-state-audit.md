# Terraform Track — Current-State Audit

Branch: `feat/terraform-labs-expansion`, base `origin/main` @ `0503267b`.
Audit method: direct inspection of the working tree, the verifier/orchestrator
source, and the automated test suites. Every requirement type and test count
below was confirmed by reading the code and running the suites, not inferred
from file names.

## 1. Where Terraform lives in the platform

| Area | Location |
|---|---|
| Lab content | `labs/terraform/tf-*/lab.yaml` + `setup/` fixtures |
| Track metadata | `labs/terraform/track.yaml` |
| Sandbox image | `infrastructure/docker/sandbox-terraform.Dockerfile` (offline provider mirror, pinned Terraform CLI version, no network egress) |
| Lab schema / registry | `services/lab-orchestrator/src/lab-definition.ts`, `lab-registry.ts` |
| Provider wiring | `services/lab-orchestrator/src/providers/terraform-provider.ts` |
| Static HCL analysis | `services/lab-orchestrator/src/terraform/hcl.ts` (605 lines), `references.ts` (321 lines) |
| Requirement schemas | `services/lab-orchestrator/src/requirements.ts` (terraform section) |
| Verifier handlers (state-based) | `services/verifier/src/handlers/terraform.ts` (353 lines) |
| Verifier handlers (config-based) | `services/verifier/src/handlers/terraform-config.ts` (559 lines) |
| Frontend | `apps/web/src/lib/environmentInfo.ts`, `apps/web/src/pages/ClassroomLabsPage.tsx` |
| Catalog | `services/lab-orchestrator/src/providers/catalog.ts` (`terraform` → container isolation) |

No certification/study/question subsystem exists anywhere in current code —
see §6.

## 2. Existing labs (13 — verified, not assumed)

Every lab below was read in full (not just its filename) and cross-checked
against `services/lab-orchestrator/test/terraform-labs.test.ts` (124 passing
tests) and the verifier's 91 passing terraform tests.

| ID | Slug | Title | Topic | Difficulty | Minutes | Order |
|---|---|---|---|---|---|---|
| TF-001 | tf-001-init-plan-apply | Terraform Init, Plan & Apply | workflow | beginner | 30 | 1 |
| TF-011 | tf-011-execution-plan | Reading and Saving an Execution Plan | workflow | beginner | 35 | 2 |
| TF-012 | tf-012-destroy | Destroying Infrastructure Safely | workflow | beginner | 30 | 3 |
| TF-002 | tf-002-variables | Variables and Input Values | variables | beginner | 35 | 5 |
| TF-003 | tf-003-outputs | Outputs and Exposed Values | outputs | beginner | 30 | 6 |
| TF-004 | tf-004-state | Terraform State | state | intermediate | 40 | 9 |
| TF-005 | tf-005-dependencies | Multiple Resources and Dependencies | dependencies | intermediate | 40 | 10 |
| TF-016 | tf-016-explicit-dependencies | Explicit Dependencies with depends_on | dependencies | intermediate | 35 | 11 |
| TF-006 | tf-006-locals-data | Local Values and Data Sources | expressions | intermediate | 40 | 12 |
| TF-017 | tf-017-complex-types | Complex Types | types | intermediate | 40 | 13 |
| TF-018 | tf-018-expressions | Expressions and Functions | expressions | intermediate | 45 | 14 |
| TF-025 | tf-025-custom-conditions | Custom Conditions | conditions | advanced | 45 | 23 |
| TF-026 | tf-026-local-backend | The Local Backend | backends | intermediate | 40 | 24 |

**Note:** `order` is not contiguous. Numbers 4, 7, 8, 13 (reused for a
different topic order than the ID), 15, 19–22 are unassigned — this gap maps
closely onto the missing curriculum topics identified in Phase 3 and is used
there rather than treated as accidental.

### Validation coverage per lab (confirmed, not assumed)

All 13 labs use `requirements:` built entirely from the 14 requirement types
actually implemented today (§4) — `terraform_initialized`,
`terraform_resource_exists`, `terraform_output_equals`, `terraform_state_absent`,
`terraform_resource_references`, `terraform_output_references`,
`terraform_resource_literal_absent`, `terraform_variable_declared`,
`terraform_locals_declared`, `terraform_data_source_declared`,
`terraform_resource_depends_on`, `terraform_variable_validation`,
`terraform_resource_condition`, `terraform_check_declared` — plus the generic
`file_exists` / `file_content` / `file_content_absent` / `path_absent` /
`directory_exists` checks. Every lab pairs a **state-based** check (did the
apply actually produce this) with a **configuration-based semantic** check
(was it produced by a reference/variable/data source rather than a hand-typed
literal). This is a deliberate, consistently-applied anti-cheat design — see
the design-rationale comments inside each `lab.yaml` (e.g. TF-005's
checksum-based dependency proof, TF-004's saved-plan sequencing proof,
TF-009-equivalent reasoning absent today only because TF-009 doesn't exist
yet on this platform).

### Automated test coverage (run, not assumed)

```
npx vitest run --root services/lab-orchestrator \
  test/terraform-labs.test.ts test/terraform-hcl.test.ts test/terraform-hcl-references.test.ts
→ 3 test files, 124 tests, all passing (1.64s)

npx vitest run --root services/verifier \
  test/terraform-config-requirements.test.ts test/terraform-config-truncation.test.ts \
  test/terraform-lab-certification.test.ts test/terraform-labs-literals.test.ts \
  test/terraform-sensitive-output.test.ts test/terraform-state-absent.test.ts \
  test/lab-product-audit-terraform.test.ts
→ 7 test files, 91 tests, all passing (2.00s)

npm run validate:labs
→ 117 labs registered from 117 lab.yaml files; 0 errors, 0 warnings
```

Full command output summaries are repeated in `05-recovery-test-report.md`.

### Compatibility with current platform

All 13 are fully compatible by construction — they're the current platform's
own content. No duplicate or conflicting lab IDs exist among them.

## 3. Student progress / certification schema fields already supported

Per-lab `lab.yaml` supports (and the 13 labs use) a `certification:` block:

```yaml
certification:
  - certification: TERRAFORM-ASSOCIATE   # z.string().min(1).max(32)
    relevant: true
    domains: [use-the-terraform-cli, read-and-write-configuration]  # free-form kebab slugs
```

validated by `certificationSchema` in `lab-definition.ts` (`.strict()` — no
`objectives` field is accepted). Labs also carry `skills:` (dotted skill IDs,
e.g. `terraform.workflow.init`) checked for duplicates at validation time.
There is no numeric-domain, no HashiCorp-exam-objective-code concept anywhere
in current code — domains are free-text slugs with no fixed vocabulary.

## 4. Verifier capability inventory (the real constraint for Phase 2/3)

Implemented Terraform requirement types, confirmed by reading
`services/lab-orchestrator/src/requirements.ts` and
`services/verifier/src/handlers/terraform*.ts` — no type exists outside this
list:

**State-based** (`terraform.ts`): `terraform_initialized`,
`terraform_resource_exists` (type+name presence only — no attribute-value
check), `terraform_state_absent`, `terraform_output_equals`.

**Config-based, static HCL analysis** (`terraform-config.ts`):
`terraform_resource_references`, `terraform_output_references`,
`terraform_resource_literal_absent`, `terraform_variable_declared`,
`terraform_locals_declared`, `terraform_data_source_declared`,
`terraform_resource_depends_on`, `terraform_variable_validation`,
`terraform_resource_condition`, `terraform_check_declared`.

**Capabilities that do not exist today, confirmed absent from both
`requirements.ts` and the handler files** (not merely unused — grepped for and
not found anywhere in the codebase):

- Generic resource-**attribute equality** (e.g. "attribute `min` equals
  `8000`"). Only *presence* (`terraform_resource_exists`) and *output*
  equality (`terraform_output_equals`) exist.
- **Module-scoped** resource assertions. `parseTerraformState()` in
  `services/verifier/src/sandbox-reader.ts` drops the `module` key from each
  state entry when parsing (confirmed by reading the parser, lines 427–471) —
  two different module calls that each create a `local_file.app_manifest`
  are indistinguishable to every current check.
- **Lifecycle meta-argument** assertions (`prevent_destroy`,
  `create_before_destroy`, `ignore_changes`). `terraform_resource_condition`
  exists but checks `precondition`/`postcondition` blocks, a different
  Terraform feature.
- Generic `terraform fmt`/`terraform validate` checks as standalone
  requirement types (validity is only ever inferred indirectly, through
  `terraform_initialized` + state-based checks succeeding).

This gap — not file layout, not lab-authoring style — is the primary finding
that shapes Phase 2 (§ `02-historical-branch-analysis.md`,
`03-gap-analysis.md`).

> **Update, TF-EXPANSION-002:** all three capability gaps listed above were
> closed. Attribute equality shipped as `terraform_resource_attribute_equals`;
> module-scoping shipped as an optional `module` field on
> `terraform_resource_exists`/`terraform_resource_attribute_equals`, backed
> by a `parseTerraformState()` upgrade that now preserves the `module` key;
> lifecycle shipped as `terraform_resource_lifecycle`. `terraform fmt`/
> `validate` as a standalone check remains absent — investigated and
> deferred, since it requires a sandbox-provider capability
> (`inspectionCommands`) the Terraform provider does not currently declare.
> Full detail: `docs/terraform-expansion/06-verifier-upgrade.md`,
> `07-module-state-support.md`, `08-lifecycle-validation.md`.

## 5. Sandbox execution

`infrastructure/docker/sandbox-terraform.Dockerfile` installs a pinned
Terraform CLI and an **offline provider mirror** (`terraform providers
mirror`, verified against `terraform_<version>_SHA256SUMS`) so `terraform
init` never touches the network. Every lab's `environment.provider: terraform`
+ `isolation: container` runs here. This is consistent across all 13 labs and
is the sandbox model any recovered or new lab must also target — no lab may
require real cloud credentials or network access, matching the project's
existing `never put a value in a verifier detail` / `local Terraform
resources only` posture already established.

## 6. What does not exist on current main

- No certification-question bank, no study-unit content, no coverage-gate
  script (`certification:terraform` or similar) for any track. Confirmed
  by exhaustive grep — zero hits for `questions/domain`, `study/tf-c`,
  `certification-004` anywhere in `services/*/src`.
- No module-aware or lifecycle-aware verification (§4).
- No frontend rendering of certification questions or study material — the
  only certification-shaped reference in `apps/web` is the generic
  `environmentInfo.ts` provider label and the classroom filter placeholder
  text; neither renders quiz content.

These gaps are evaluated against the historical branch's content in
`02-historical-branch-analysis.md` and turned into a build plan in
`03-gap-analysis.md`.
