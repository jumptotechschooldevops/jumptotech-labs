# `origin/platform-terraform` — Historical Branch Analysis

Inspected read-only via `git show`/`git ls-tree` against `origin/platform-terraform`
(tip `8d2d517d`). This branch predates the current multi-provider architecture
(its own log shows it introducing Kubernetes labs, then "a multi-provider lab
engine for Kubernetes, Linux and Terraform" in a single commit, `6a0e79bc`) and
was never merged to main. Nothing in it has been pushed to, or run against,
current main.

## 1. Terraform-relevant files on that branch

```
labs/terraform/certification-004.yaml
labs/terraform/questions/domain-{1..8}-*.yaml        (8 files)
labs/terraform/study/tf-c0{1..4}-*.yaml               (4 files)
labs/terraform/tf-001 .. tf-010/lab.yaml               (10 labs)
services/lab-orchestrator/src/providers/terraform-provider.ts
services/lab-orchestrator/src/terraform/{hcl,state}.ts
services/lab-orchestrator/test/terraform-{catalog,hcl,state}.test.ts
services/verifier/src/handlers/terraform.ts
services/verifier/test/terraform-requirements.test.ts
infrastructure/docker/sandbox-terraform.Dockerfile
```

## 2. The 10 historical labs, read in full

| ID | Slug | Title | Requirement types used |
|---|---|---|---|
| TF-001 | tf-001-init-plan-apply | Terraform Init, Plan & Apply | basic |
| TF-002 | tf-002-variables | Variables | basic |
| TF-003 | tf-003-outputs | Outputs | basic |
| TF-004 | tf-004-state | State | basic |
| TF-005 | tf-005-multiple-resources | Multiple Resources and Dependencies | `terraform_valid`, `terraform_state_contains`, `terraform_resource_attribute`, `terraform_resource_count`, `file_exists` |
| TF-006 | tf-006-data-and-locals | Local Values and Data Sources | `terraform_valid`, `terraform_locals_declared`, `terraform_data_source_declared`, `terraform_state_contains`, `terraform_resource_attribute`, `file_exists` |
| TF-007 | tf-007-modules | Building a Reusable Module | `terraform_valid`, `directory_exists`, `file_exists`, `terraform_module_exists`, `terraform_module_input`, `terraform_resource_exists` (module-scoped), `terraform_output_equals` |
| TF-008 | tf-008-lifecycle | Resource Lifecycle Rules | `terraform_valid`, `terraform_resource_lifecycle` (×3 settings), `terraform_state_contains`, `file_exists` |
| TF-009 | tf-009-import-state | Importing Existing Resources | `terraform_initialized`, `terraform_valid`, `terraform_state_contains`, `terraform_resource_attribute` (×3: `result`, `min`, `max`) |
| TF-010 | tf-010-troubleshooting | Troubleshooting a Broken Configuration | `terraform_valid`, `terraform_formatted`, `terraform_state_contains`, `terraform_resource_attribute`, `terraform_module_input`, `terraform_output_equals` |

Content quality is high across all ten: each has a realistic incident-style
story, graduated hints, an anti-cheat rationale comment at the top of the
file, and HashiCorp-sourced references. TF-005 through TF-010 in particular
are well-designed — the writing style and pedagogical structure match the
current platform's labs closely (same author voice, same "what makes this
hard to fake" discipline). The problem is entirely mechanical, not content
quality — see §4.

### TF-005 / TF-006 — not actually a conflict

Both exist under the same ID on current main, with the same titles
("Multiple Resources and Dependencies", "Local Values and Data Sources") and
overlapping objectives. Reading both versions side by side: **current main's
TF-005/TF-006 are a strict evolution** of the historical ones — same core
scenario, rewritten onto the current platform's semantic-reference checks
(`terraform_resource_references` with checksum-based proof, in place of the
historical `terraform_resource_attribute equals`). Current main's versions
are harder to game and already battle-tested (124 orchestrator + 91 verifier
tests green). There is no genuine ID collision to resolve — see
`03-gap-analysis.md` §1 for the formal resolution and
`05-recovery-test-report.md` for confirmation that no change is needed here.

## 3. Study materials and certification content

`certification-004.yaml` is a machine-readable copy of HashiCorp's official
Terraform Associate (004) exam content outline — domains, objective codes,
a "coverage gate" description (`npm run certification:terraform`, which does
not exist on current main). The 8 `questions/domain-*.yaml` files hold
exam-style multiple-choice/single-choice questions (sampled `domain-5-modules.yaml`:
module source syntax, `TFQ-501`..) each with an explanation and an official
HashiCorp doc link. The 4 `study/tf-c0*.yaml` files are structured study
notes (infrastructure-as-code concepts, remote state & locking, HCP
Terraform, module versioning).

This is solid, original, well-sourced content — written from and citing the
official HashiCorp docs rather than paraphrased marketing copy. It is,
however, entirely inert on current main: no loader, no API route, no
progress-tracking schema, and no frontend component reads any of
`certification-004.yaml` / `questions/` / `study/` today (confirmed by
exhaustive grep in `01-current-state-audit.md` §6). Recovering the files
verbatim would add content the platform cannot serve.

## 4. Why none of TF-007 – TF-010 can be copied over as-is

This is the single largest finding of the audit. All four labs depend on
verifier/orchestrator capabilities that simply do not exist on current main —
confirmed by grep across `services/lab-orchestrator/src/requirements.ts` and
every file under `services/verifier/src/handlers/`:

| Requirement type (historical) | Exists on current main? | Used by |
|---|---|---|
| `terraform_valid` | **No** | all of TF-005–010 |
| `terraform_state_contains` | **No** (closest: `terraform_resource_exists`, presence-only) | TF-005, 006, 007, 008, 009, 010 |
| `terraform_resource_attribute` (arbitrary attribute equals/contains) | **No** | TF-005, 006, 009, 010 |
| `terraform_resource_count` | **No** | TF-005 |
| `terraform_module_exists` | **No** | TF-007 |
| `terraform_module_input` | **No** | TF-007, TF-010 |
| `terraform_resource_lifecycle` | **No** | TF-008 |
| `terraform_formatted` | **No** | TF-010 |
| module-scoped `terraform_resource_exists` | **No** — `parseTerraformState()` drops the `module` field entirely (`services/verifier/src/sandbox-reader.ts:427-471`) | TF-007, TF-010 |

This is not a cosmetic schema rename. Three of the four are architecturally
blocked:

- **TF-007 (Modules)** needs to tell `module.ledger.local_file.app_manifest`
  apart from `module.accounts.local_file.app_manifest`. The state parser
  discards module path information before a handler ever sees it, so even a
  1:1 port of the lab's two "module X created its manifest" checks would both
  silently pass as soon as **either** module ran — the opposite of what the
  lab is trying to prove.
- **TF-008 (Lifecycle)** needs to read `prevent_destroy` /
  `create_before_destroy` / `ignore_changes` out of a resource's `lifecycle`
  block. No handler reads that block for those arguments; the one lifecycle
  handler that exists (`terraform_resource_condition`) is for a different
  Terraform feature (`precondition`/`postcondition`).
- **TF-010 (Troubleshooting)** depends on module-scoped checks (its `audit`
  module) and a dedicated `terraform fmt` check, both absent for the same
  reasons as above.

**TF-009 (Import State)** is the one lab blocked only by the *attribute*
gap, not a structural one — it never touches modules or lifecycle. It is
adaptable (see `03-gap-analysis.md` §3) by re-expressing the three attribute
checks as an output the student must declare plus a reference check, using
types that already exist (`terraform_output_equals`,
`terraform_resource_references`, `terraform_resource_literal_absent`).
Even so, the adapted version cannot fully reproduce the original's
anti-gaming guarantee without the missing attribute-equality primitive — see
`03-gap-analysis.md` §3 for the specific residual gap and why it was not
shipped in this pass.

## 5. What this branch's test suite checked, for context

`services/lab-orchestrator/test/terraform-catalog.test.ts`,
`terraform-hcl.test.ts`, `terraform-state.test.ts` and
`services/verifier/test/terraform-requirements.test.ts` test the historical
handler implementations for the types in the table above. These tests exist
*on that branch only* and do not run against current main's codebase (the
handler files they test — `services/verifier/src/handlers/terraform.ts` as it
existed there — are a different, older implementation than the one on main
today). They were read for reference but not executed in this audit, since
running them would require checking out the historical source tree, which is
out of scope ("read-only Git commands" / "do not merge the entire historical
branch").

## 6. Conclusion feeding Phase 2

- **Preserve as-is:** all 13 current labs — no action.
- **No conflict to resolve:** TF-005/TF-006 — current main's versions are
  already the superseding, tested implementation.
- **Not recoverable without new platform capability:** TF-007, TF-008,
  TF-010 (module support, lifecycle support).
- **Recoverable with adaptation, but with a known residual gap:** TF-009.
- **Valuable but orphaned, needs new integration surface, not just a file
  copy:** certification questions, study units, coverage gate.

Full reasoning and the concrete adaptation design are in
`03-gap-analysis.md`.

> **Update, TF-EXPANSION-002:** the "not recoverable without new platform
> capability" line above is no longer current. Module-scoped resource
> addressing, `terraform_module_exists`/`terraform_module_input`, and a
> lifecycle handler all shipped — see `docs/terraform-expansion/06-verifier-upgrade.md`
> through `08-lifecycle-validation.md`. TF-009's residual gap (the
> narrowed-range shortcut) also closed, using the same new
> `terraform_resource_attribute_equals` primitive. TF-007, TF-008, and
> TF-010 are now implementation-ready at the platform-capability level —
> see the TF-EXPANSION-002 final report §10 for the precise remaining
> gating items, if any, per lab. Certification content remains orphaned
> exactly as described above; that integration surface was out of scope
> for TF-EXPANSION-002 too (see `09-certification-inventory.md`).
