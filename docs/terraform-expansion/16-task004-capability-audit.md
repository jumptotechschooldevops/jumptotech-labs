# TF-EXPANSION-004 — Phase 0 Capability Audit

## 1. Baseline verification

```
$ git status --short          → clean (before any change)
$ git branch --show-current   → feat/terraform-labs-expansion
$ git log -1 --oneline        → 40af4525 feat(terraform): expand curriculum to 17 labs and enhance verification engine
$ git show --stat HEAD        → 46 files changed, 7405 insertions(+), 8 deletions(-)
$ git diff-tree --no-commit-id --name-only -r HEAD | wc -l   → 46
```

`npm run validate:labs` → 121 labs, 0 errors. Verifier 2138/2138. Orchestrator
1567 passed / 296 skipped. Both workspaces typecheck clean.

## 2. The "41 vs 46" discrepancy — resolved

TF-EXPANSION-003A's own final report said "Staged: exactly 41 intended
files." That number was a narrative error in that report, not an actual
git problem: the `git add` command run during that task passed **18**
explicit path arguments (6 individual files + 5 directories + 8 test
files... — precisely, 6 source files, 5 directory arguments, 8 test file
arguments = **19** arguments, confirmed by reconstructing the exact command
from that session's transcript), several of which were directories that
git expanded recursively. Multiplying out each directory argument's actual
file count:

| Argument | Files it expanded to |
|---|---|
| 6 individual source/learning-path files | 6 |
| `docs/terraform-expansion/` | 15 |
| `labs/terraform/tf-007-modules/` | 2 |
| `labs/terraform/tf-008-lifecycle/` | 3 |
| `labs/terraform/tf-009-import-state/` | 3 |
| `labs/terraform/tf-010-troubleshooting/` | 9 |
| 8 individual test files | 8 |
| **Total** | **46** |

This matches the committed file count exactly. Every one of the 46 files
was independently re-verified against the expected TF-EXPANSION-001/002/003
output set (no `.tfstate`, no `.terraform/`, no `.env`, no credential
patterns, nothing outside the designed scope) by reading
`git diff-tree --no-commit-id --name-only -r HEAD` in full and checking
every path. **No unintended file was committed.** The commit was not
rewritten or amended, per the task's explicit instruction.

## 3. Sandbox and verification-engine inspection

- **Terraform CLI in the sandbox image:** 1.9.8 (`infrastructure/docker/sandbox-terraform.Dockerfile`, `ARG TERRAFORM_VERSION=1.9.8`), confirmed live
  by `docker exec ... terraform version` against the real,
  **not-rebuilt** `jumptotech/lab-terraform:latest` image (id `c670ba698602`,
  unchanged before and after this task).
- **Offline provider mirror:** exactly `hashicorp/local` 2.5.2 and
  `hashicorp/random` 3.6.3. No network egress; `direct { exclude = [...] }`
  makes any other provider or version fail `init`, not silently fetch it.
- **Verifier capabilities confirmed present** (from TF-EXPANSION-002):
  module-aware state addressing, `terraform_resource_attribute_equals`,
  `terraform_resource_lifecycle`, `terraform_module_exists`/`_input`. All
  reused as-is for this task's labs — see `18-task004-verification-coverage.md`
  for exactly what each new lab needed on top.

## 4. Provider-schema inspection — the finding that blocks TF-014

Run directly, against the real Terraform CLI with the exact two providers
this sandbox mirrors:

```
$ terraform providers schema -json
```

parsed for every resource's `block_types` (the field that would list any
nested, repeatable block a `dynamic` block could generate):

| Provider | Resource types | `block_types` |
|---|---|---|
| `hashicorp/local` | `local_file`, `local_sensitive_file` | **none** |
| `hashicorp/random` | `random_bytes`, `random_id`, `random_integer`, `random_password`, `random_pet`, `random_shuffle`, `random_string`, `random_uuid` | **none** |
| `terraform.io/builtin/terraform` (built into the CLI, needs no mirror) | `terraform_data` | **none** |

Every resource available to this sandbox, offline, is a flat argument
resource — none has a nested, provider-defined repeatable block for
`dynamic` to generate. This is the exact, genuine technical dependency the
task anticipated and explicitly permitted documenting rather than working
around: "Do not pretend that generating a JSON list is equivalent to
generating dynamic nested blocks... If genuinely blocked, document the
technical dependency and continue the other seven labs." See
`17-task004-lab-designs.md` §TF-014 for the full writeup and the exact
provider capability that would unblock it.

## 5. Pre-implementation readiness assessment, per lab

| Lab | Platform-ready before any new code? | What was actually needed |
|---|---|---|
| TF-013 Count and for_each | Mostly — needed one small addition | `terraform_resource_instance_count` (new) |
| TF-014 Dynamic Blocks | **No — architecturally blocked** | A provider with a real nested block, not in the offline mirror |
| TF-019 Multiple Environments | **Yes** | Confirmed via a real `terraform workspace new` + apply that `terraform.tfstate.d/<env>/terraform.tfstate` is readable with existing `dir:`-scoped checks — no new capability |
| TF-020 Sensitive Variables/Outputs | Mostly — needed two small additions | `has_sensitive` on `terraform_variable_declared`; `terraform_output_sensitive` (new) |
| TF-021 Provider Version Constraints | No | `terraform_required_version_declared`, `terraform_provider_requirement` (both new) |
| TF-022 Safe Refactoring (moved) | Mostly — needed one new check, plus a bug fix | `terraform_moved_declared` (new); **found and fixed** a real gap in `terraform_state_absent` (no module scoping — see `19-task004-test-report.md`) |
| TF-023 Infrastructure Drift | **Yes** | No new capability |
| TF-024 terraform test | Partially — static grading only | `terraform_test_suite_declared`, `terraform_test_run_declared` (new), plus a scanner extension for `.tftest.hcl` files; genuine `terraform test` execution-based grading remains out of reach for the same reason `terraform_formatted` is (no sandbox-provider `inspectionCommands`) |

This table was produced **before** writing any lab content, per the task's
explicit instruction not to assume every proposed lab is platform-ready.
