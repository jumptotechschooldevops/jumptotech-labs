# TF-EXPANSION-005 — Advanced Labs Design (TF-036–050)

Design only, per the task's own framing ("design TF-036–045 ... and
TF-046–050") — none of the 15 labs below are implemented this task. Each
entry states what makes it genuinely distinct from every one of the 35
shipped labs, since the task's explicit instruction is "no duplication of
the first 35."

## 1. TF-036–045 — Production incident troubleshooting (10 labs)

Distinct from TF-010 (module-scoped faults), TF-033 (flat, timed, four
independent faults), and TF-035 (drift + lock + broken pipeline, composed)
by incident *class*, not just by changed variable names. Each entry below
is a different category of real-world Terraform failure this track has
not yet taught.

| ID | Incident | What's genuinely new | Validation approach |
|---|---|---|---|
| TF-036 | Stuck-apply triage | Telling a genuinely long-running provisioner apart from a hung one — reading `terraform apply` progress markers (`Still creating... [Ns elapsed]`) instead of guessing | Config-based: student writes a note identifying which of two concurrent "slow" resources is legitimately slow vs. actually stuck (one's provisioner never terminates); `file_content` check on the written diagnosis |
| TF-037 | Provider upgrade breaks `plan` | A version bump (`~> 2.0` to `~> 3.0`-shaped) changes a provider's schema; diagnosing the resulting plan error and pinning correctly — an *incident*, not TF-021's declarative-only lesson | `terraform_initialized` + a file_content check on the corrected `required_providers` constraint + a real plan succeeding afterward |
| TF-038 | `for_each` key churn | A `count`-to-`for_each` migration done with the wrong key (index instead of a stable name) causes unwanted destroy/recreate; diagnosing "Plan: 1 to destroy, 1 to add" when it should read "0 changes" | `terraform_resource_exists` module-scoped + a saved plan showing zero destroys — deepens TF-013 into an incident rather than re-teaching it |
| TF-039 | Resource address collision | Two `.tf` files in the same configuration each declare `resource "local_file" "same_name"`; diagnosing "already declared" against a real multi-file layout | `terraform_initialized` after the fix; `file_content_absent` proving only one declaration remains |
| TF-040 | Dependency cycle | A real "Cycle:" error from two resources that reference each other's attributes; breaking the cycle correctly (introducing a third value, not deleting the relationship) | `terraform_resource_references` confirming the real dependency direction post-fix |
| TF-041 | Unmarked sensitive leak | A data source's output appears unredacted in `terraform plan`'s own text output because `sensitive = true` was never set; incident response + a written note on the exposure window | Reuses TF-020's sensitive-output check, now framed as "find and close a real leak" rather than "declare sensitive from scratch" |
| TF-042 | Workspace mix-up | Applying to the wrong `terraform workspace` (staging vs. production, same configuration); first genuinely hands-on lab using `terraform workspace new/select/list` as a safety practice, not just contrasted conceptually (TF-019 only contrasts tfvars vs. workspaces in prose) | `terraform_output_equals` per-workspace, proving state is genuinely workspace-scoped |
| TF-043 | Lock-file mismatch | ".terraform.lock.hcl` committed by one teammate on one platform causes "Inconsistent dependency lock file" for another; diagnosing and running `terraform providers lock -platform=...` correctly — distinct from TF-028's runtime state lock, a *dependency* lock | `file_exists` on the corrected multi-platform lock file; `file_content` checking for the added platform hash block |
| TF-044 | Silent output breakage | A refactor leaves an output evaluating to `null` with **no error at all** — the first lab in this track where nothing fails loudly; diagnosing a silent regression by comparing before/after `terraform output -json` | `terraform_output_references` plus a `file_content_absent` check that the output is not literally the empty string/null in the final state |
| TF-045 | State file committed to git | Discovering `terraform.tfstate` was committed to version control; recognizing the real values it exposes and writing a remediation plan (not performing a real git-history rewrite, out of scope) | Written `REMEDIATION.md` with required sections, same graded-analysis pattern as TF-027/031 |

## 2. TF-046–050 — Independent technical interview challenges (5 labs)

Distinct from every prior lab by **assessment format**, not incident
flavor — each tests a skill no existing lab format exercises.

| ID | Format | What it tests that nothing else does | Validation approach |
|---|---|---|---|
| TF-046 | Build from a verbal spec | Synthesis from a one-paragraph natural-language requirement with **zero** starter resource scaffolding (only `versions.tf`) — TF-032's capstone still hands the student two already-declared resources to extend from | Entirely outcome-based: `terraform_resource_exists`/`terraform_output_equals` describing only the *result* the spec implies, never naming the student's internal resource names |
| TF-047 | Explain while fixing | A troubleshooting lab (reusing TF-033's fault-injection technique) that additionally requires a timestamped `EXPLANATION.md` written *during* the fix, not after — simulating narrating reasoning out loud in a live interview | `file_content` checks for required diagnostic vocabulary (not just a correct final fix) |
| TF-048 | Code review, not code | Given a deliberately flawed configuration the student must **not** apply yet, write a structured `REVIEW.md` naming specific issues (missing validation, an unmarked sensitive value, a hardcoded value that should be a variable) before fixing any of them | Review-first grading: a `file_content` check on `REVIEW.md` naming each planted issue, applied *before* any `terraform_resource_*` check on the fix |
| TF-049 | Whiteboard, written only | A pure systems-design question ("50 similar microservice configs, minimal duplication") graded as structured written analysis, no `.tf` file at all — the architecture-reasoning counterpart to TF-027/031's concept labs, but about design trade-offs instead of platform concepts | `file_content` section-heading checks, same pattern as TF-027/031, zero Terraform execution |
| TF-050 | Timed incident + stakeholder summary | TF-035's genuine-fault pattern under a tighter clock, ending in a one-paragraph summary written **for a non-technical stakeholder** — the first lab grading communication register, not just technical accuracy | `file_content_absent` check rejecting jargon terms (`Lock Info`, `moved block`, `state lock`) in the stakeholder summary specifically, forcing a genuine register shift |

## 3. Duplication check

Cross-referenced against all 35 shipped labs' `task.summary` and
`objectives` fields: no entry above repeats a shipped lab's primary
lesson. Where a new lab deliberately touches a prior topic (TF-038 reuses
`for_each`, TF-041 reuses sensitive outputs, TF-050 reuses the fault-
injection technique), the table states explicitly what is new about the
scenario or the grading, following the same standard TF-034 was held to
against TF-022 in this same task (`21-core-curriculum-completion.md` §3).

## 4. What is not designed here

No `lab.yaml`, no setup files, no verifier requirement additions. Two
entries (TF-042 workspaces, TF-043 multi-platform lock files) may need a
small, reviewable extension to what the verifier can read (workspace-
scoped state addressing for TF-042; no new capability for TF-043, since a
multi-platform lock file is still a plain text file). Flagging this now
is deliberate: identifying a capability need belongs in a design document,
not silently discovered mid-implementation in a future task.
