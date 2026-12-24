# TF-EXPANSION-004 — Verification Coverage

## 1. New verifier capabilities (9 total)

All additive, all backward-compatible (confirmed by the full pre-existing
terraform test suites staying green throughout — see
`19-task004-test-report.md`). Following the exact existing architecture:
one schema entry + one provider-map entry in `requirements.ts`, one
handler, one `registry.ts` wire-up per type.

| Type | Family | For | File |
|---|---|---|---|
| `terraform_resource_instance_count` | state | TF-013 | `terraform.ts` |
| `terraform_variable_declared.has_sensitive` (extension) | config | TF-020 | `terraform-config.ts` |
| `terraform_output_sensitive` | state | TF-020 | `terraform.ts` |
| `terraform_required_version_declared` | config | TF-021 | `terraform-config.ts` |
| `terraform_provider_requirement` | config | TF-021 | `terraform-config.ts` |
| `terraform_moved_declared` | config | TF-022 | `terraform-config.ts` |
| `terraform_state_absent.module` (extension) | state | TF-022 | `terraform.ts` |
| `terraform_test_suite_declared` | config (new scan) | TF-024 | `terraform-config.ts` |
| `terraform_test_run_declared` | config (new scan) | TF-024 | `terraform-config.ts` |

## 2. One new piece of shared infrastructure

`SandboxReader.terraformTestConfig()` / `.terraformTestPaths()`
(`sandbox-reader.ts`) — a **separate** scan for `.tftest.hcl` files,
deliberately not merged into the existing `.tf`-only `terraformConfig()`
scan. Reusing the exact same `scanHclFiles()` lexer every other
configuration check already uses, with its own memoisation cache
(`#testConfigs`), so a test file's own `assert` text can never satisfy a
check meant to read the real configuration under test, or vice versa.

## 3. One real design bug found and fixed

`terraform_state_absent`'s `address` matching had no module scoping —
confirmed to produce a false failure the moment TF-022's fixture test was
first run: a correctly-migrated, module-scoped resource sharing a type and
name with its old root address was reported as "still present at root,"
because the check compared only `type`+`name`, never `module`. Fixed by
adding an optional `module` field (omitted still means root — the same
convention `terraform_resource_exists` already established in
TF-EXPANSION-002), confirmed against the full, unmodified 24-test
`terraform-state-absent.test.ts` suite staying green. See
`19-task004-test-report.md` §3 for the before/after transcript.

## 4. Per-lab requirement count and primitive mix

| Lab | Requirements | New primitives used | Pre-existing primitives reused |
|---|---|---|---|
| TF-013 | 13 | `terraform_resource_instance_count` | `terraform_resource_attribute_equals` (incl. `instance_key`), `terraform_output_equals` |
| TF-019 | 13 | none | `terraform_resource_instance_count`\*, `terraform_resource_attribute_equals`, `terraform_output_equals`, `dir:`-scoped workspace state reads |
| TF-020 | 9 | `has_sensitive`, `terraform_output_sensitive` | `terraform_resource_exists`, `terraform_resource_attribute_equals`, `terraform_output_equals` |
| TF-021 | 7 | `terraform_required_version_declared`, `terraform_provider_requirement` | `terraform_initialized`, `terraform_resource_exists` |
| TF-022 | 16 | `terraform_moved_declared`, `terraform_state_absent.module` | `terraform_resource_exists` (module-scoped), `terraform_resource_attribute_equals`, `file_content`/`file_content_absent` (saved-plan JSON, TF-004's pattern) |
| TF-023 | 5 | none | `terraform_resource_exists`, `terraform_resource_attribute_equals`, `file_content` |
| TF-024 | 6 | `terraform_test_suite_declared`, `terraform_test_run_declared` | none (entirely new scan) |

\* TF-019 also uses `terraform_resource_instance_count`, introduced for
TF-013 but immediately reusable here — exactly the kind of small, shared
extension the task asked for rather than a one-off per lab.

**Total new fixture-based tests this task: 43** (6+5+7+7+8+4+6), all
positive-and-negative paired per requirement, covering incorrect,
incomplete, filename-only, hardcoded-substitution, missing-resource, and
(where relevant) duplicated-resource and recreation-instead-of-move
scenarios — see `19-task004-test-report.md` for the exact breakdown per
lab.

## 5. What remains genuinely ungraded, per lab, and why

- **TF-024**: whether a student's `.tftest.hcl` file, when actually run
  with `terraform test`, reports success — only its *structure* (run
  count, command, assertion count, assertion content, `expect_failures`
  presence) is graded. Closing this needs the same `inspectionCommands`
  sandbox-provider capability `terraform_formatted` has needed since
  TF-EXPANSION-002.
- **TF-022**: that a migration's *sequence* of commands (not only its
  final state and saved plan) was genuinely moved rather than recreated —
  the saved-plan JSON closes most of this gap (a destroy-and-recreate
  shows `"create"`/`"delete"` actions, never only `"no-op"`), but a
  student could in principle hand-author a plan JSON without ever running
  Terraform at all; this platform has never had, and does not add here, a
  way to cryptographically attest that an artifact came from a genuine
  CLI run.
- **TF-023**: that drift was genuinely *observed* via a real `terraform
  plan`, as distinct from the final state simply being correct — stated
  explicitly in the lab's own header and task description, consistent with
  TF-008's established precedent for the same class of limitation.
- **TF-020**: nothing ungraded beyond the inherent, unavoidable fact that
  this platform (like `sensitive = true` itself) can tell you a value was
  *marked* sensitive, never prove a human never looked at a plan output
  that happened to redact it correctly anyway.
