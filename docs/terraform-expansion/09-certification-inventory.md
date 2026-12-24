# Certification Question-Bank Inventory — TF-EXPANSION-002, Phase 7

Inspected read-only via `git show` against `origin/platform-terraform`
(tip `8d2d517d`). Every count below was produced by actually parsing the
YAML (Node + `js-yaml`), not by eyeballing file sizes or `grep -c`. No file
on that branch was modified, and nothing was merged — this is a read, and
the exact commands are reproducible from the paths named below.

No integration work was done in this task — per the task's explicit
instruction, this is inventory only. `01-current-state-audit.md` §6 and
`02-historical-branch-analysis.md` §3 already establish that no loader, API
route, or frontend component for any of this content exists on current
main.

## 1. Total questions

**101 questions**, across all 8 domain files in
`labs/terraform/questions/`.

## 2. Questions per domain

| File | Domain | Questions |
|---|---|---|
| `domain-1-infrastructure-as-code.yaml` | 1 — Infrastructure as Code with Terraform | 8 |
| `domain-2-terraform-fundamentals.yaml` | 2 — Terraform Fundamentals | 11 |
| `domain-3-core-workflow.yaml` | 3 — Core Terraform Workflow | 16 |
| `domain-4-configuration.yaml` | 4 — Terraform Configuration | 22 |
| `domain-5-modules.yaml` | 5 — Terraform Modules | 11 |
| `domain-6-state-management.yaml` | 6 — Terraform State Management | 12 |
| `domain-7-maintain-infrastructure.yaml` | 7 — Maintain and Transform Infrastructure | 9 |
| `domain-8-hcp-terraform.yaml` | 8 — HCP Terraform Capabilities | 12 |
| **Total** | | **101** |

## 3. Unique question IDs / duplicates

**101 unique IDs** (`TFQ-1xx` through `TFQ-8xx`, one numbering block per
domain) out of **101 total questions parsed**. **Zero duplicate IDs.**

## 4. Question types

| Type | Count |
|---|---|
| `single` (single-choice) | 68 |
| `multiple` (multiple-choice, 2+ correct answers) | 23 |
| `true_false` | 10 |
| **Total** | **101** |

(`true_false` is a third, distinct `type` value in the source files — it is
not folded into either of the other two. If a strict single/multiple-only
reading is wanted, `true_false` reads naturally as a constrained form of
single-choice, which would give 78 single-form / 23 multiple-choice; both
breakdowns are reported here rather than silently picking one.)

## 5. Questions with explanations / source references

**101 / 101 (100%)** carry a non-empty `explanation` field.
**101 / 101 (100%)** carry an `official_reference` field (a direct
HashiCorp documentation URL).

This is a genuinely complete, well-sourced bank — every single question was
checked individually for both fields, not sampled.

## 6. Study units

**4 study units**, in `labs/terraform/study/`:

| File | Topic |
|---|---|
| `tf-c01-infrastructure-as-code.yaml` | Infrastructure as Code concepts |
| `tf-c02-remote-state-and-locking.yaml` | Remote state and locking |
| `tf-c03-hcp-terraform.yaml` | HCP Terraform |
| `tf-c04-module-versions.yaml` | Module and provider version constraints |

## 7. Missing certification objectives

`certification-004.yaml` declares **37 official objectives** across the 8
domains (`1a`–`1c`, `2a`–`2d`, `3a`–`3g`, `4a`–`4h`, `5a`–`5d`, `6a`–`6d`,
`7a`–`7c`, `8a`–`8d`).

Cross-referencing every question's `objective` field against that list:

**0 objectives are missing question coverage.** All 37 declared objectives
have at least one question (the minimum found was 2 questions, e.g. `1c`;
most have 3). All 37 objective codes appearing on questions also appear in
the catalog — no question references an objective the catalog doesn't
declare, i.e. no stale or orphaned objective codes either.

**This is a different, narrower claim than "every objective has a hands-on
lab."** The 37-objective, 101-question bank existed only on the unmerged
historical branch and is a closed, internally consistent set on its own
terms. It says nothing about whether current main's 14 shipped Terraform
labs (or the 35-lab roadmap in `04-terraform-35-labs-roadmap.md`) exercise
all 37 objectives hands-on — that is a materially smaller number today (the
14 shipped labs' own `certification:` blocks name far fewer distinct
domains), and closing that gap is curriculum work, not a question-bank
property. This document reports only what Phase 7 asked for: the
question-bank's own internal completeness.

## 8. What this means for a future integration

If this content is integrated in a later wave (tracked as its own item in
`03-gap-analysis.md` §4 and the final report's recommended scope), it
arrives complete and ready to serve as-is: no missing objectives to fill in,
no duplicate IDs to deduplicate, no unexplained or unsourced questions to
rewrite first. The work that wave would need is purely platform-side — a
loader, an API surface, a progress-tracking schema extension, and a
frontend component — none of which this task implemented, per its explicit
scope boundary.
