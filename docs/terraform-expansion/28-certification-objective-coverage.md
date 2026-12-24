# TF-EXPANSION-005A — Certification Objective Coverage (Phase 4)

## 1. Correction of `23-certification-coverage-matrix.md`

That document was built from secondhand description
(`09-certification-inventory.md`'s summary of the historical branch) and
got two things wrong:

1. **It assumed the Terraform Associate exam is "003," 9 domains,
   domain-level only.** The actual catalog, `certification-004.yaml`, read
   directly from `origin/platform-terraform` for this audit (`git show
   origin/platform-terraform:labs/terraform/certification-004.yaml`), is
   **Terraform Associate (004), 8 domains, 37 lettered objectives**
   (`1a`–`1c`, `2a`–`2d`, `3a`–`3g`, `4a`–`4h`, `5a`–`5d`, `6a`–`6d`,
   `7a`–`7c`, `8a`–`8d`). Domain 6 is "Terraform state management," not
   "Implement and maintain state"; domain 8 is "HCP Terraform," not a
   generic "domain 9."
2. **It mapped at domain level and treated that as objective coverage.**
   The task explicitly warns against this. §2 below maps every one of the
   37 objectives individually, using each lab's actual task content, not
   its `certification.domains` field.

`certification-004.yaml` itself does not exist on this branch
(`feat/terraform-labs-expansion`) — confirmed by `find` across the
working tree. Neither does any study unit or question file
(`labs/terraform/study/`, `labs/terraform/questions/`) — all of that
content lives only on the unmerged `origin/platform-terraform` branch.
**Every "related study materials" / "related practice questions" column
below is "none on this branch," not a placeholder.** This is the single
most consequential correction this audit makes to Phase 4: the prior
report implied a richer support structure than actually exists here.

Six of this task's own new labs' `certification.domains` fields used the
wrong domain numbers against this corrected catalog (confusing an
informal in-repo numbering with HashiCorp's own); all six were corrected
— see `21-core-curriculum-completion.md` §7.

## 2. Full 37-objective matrix

`practice` is HashiCorp's own classification in `certification-004.yaml`:
`hands-on` (teach it in a lab) or `conceptual` (no artifact to inspect —
HashiCorp itself does not expect a lab here). Coverage status reflects
what this branch actually contains, not what the ideal curriculum would.

| ID | Description | Practice (HashiCorp) | Related labs | Study/questions | Coverage | Missing knowledge | Recommended improvement |
|---|---|---|---|---|---|---|---|
| 1a | Explain what IaC is | conceptual | none | none on this branch | **MISSING** | No conceptual asset at all teaches this directly | Write a short conceptual lab (TF-027/031 pattern) or restore the historical study unit |
| 1b | Describe the advantages of IaC patterns | conceptual | none | none on this branch | **MISSING** | Same as 1a | Same as 1a |
| 1c | Multi-cloud/hybrid/service-agnostic workflows | conceptual | none | none on this branch | **MISSING** | No lab discusses multi-cloud explicitly (every lab here is single-provider, offline) | A short written comparison lab, same pattern as TF-027 |
| 2a | Install and version providers | hands-on | TF-001, TF-021 | none | **FULL** | — | — |
| 2b | Describe how Terraform uses providers | hands-on | TF-001, TF-014 | none | **FULL** | — | — |
| 2c | Write config using multiple providers | hands-on | TF-032 (local + random together) | none | **FULL** | Only ever two providers at once, never three+ | Low priority — a capstone could exercise three |
| 2d | Explain how Terraform uses/manages state | hands-on | TF-004 | none | **FULL** | — | — |
| 3a | Describe the Terraform workflow | hands-on | TF-001 | none | **FULL** | — | — |
| 3b | Initialize a working directory | hands-on | TF-001 | none | **FULL** | — | — |
| 3c | Validate a configuration | hands-on | TF-010, TF-029, TF-033 | none | **FULL** | — | — |
| 3d | Generate/review an execution plan | hands-on | TF-011 | none | **FULL** | — | — |
| 3e | Apply changes | hands-on | TF-001 | none | **FULL** | — | — |
| 3f | Destroy infrastructure | hands-on | TF-012 | none | **FULL** | — | — |
| 3g | Apply formatting/style (`terraform fmt`) | hands-on | TF-029 (script references `fmt -check`) | none | **PARTIAL** | `terraform_formatted` was never implemented (deferred since TF-EXPANSION-002 — see `06-verifier-upgrade.md` §4); no lab genuinely exercises reformatting misformatted code | Implement `terraform_formatted` via a saved-`fmt`-output-file pattern (student runs `terraform fmt -check -diff > fmt-report.txt`, verifier reads it), the same plain-artifact pattern already used elsewhere |
| 4a | Resource and data blocks | hands-on | TF-001, TF-006 | none | **FULL** | — | — |
| 4b | Cross-resource references | hands-on | TF-005 | none | **FULL** | — | — |
| 4c | Variables and outputs | hands-on | TF-002, TF-003 | none | **FULL** | — | — |
| 4d | Complex types | hands-on | TF-017 | none | **FULL** | — | — |
| 4e | Dynamic configuration (expressions/functions) | hands-on | TF-014, TF-018 | none | **FULL** | — | — |
| 4f | Resource dependencies (`depends_on`, lifecycle) | hands-on | TF-008, TF-016 | none | **FULL** | — | — |
| 4g | Custom conditions | hands-on | TF-025 | none | **FULL** | — | — |
| 4h | Sensitive data, incl. Vault, ephemeral/write-only | hands-on | TF-020 (sensitive marking only) | none | **PARTIAL** | Vault integration and ephemeral values/write-only arguments (both explicitly named as 004-specific additions in the catalog's own notes) are not taught anywhere | A short lab on `ephemeral` variables/write-only arguments is buildable offline (no Vault needed — `ephemeral` is a language feature); Vault itself needs a real service and should stay conceptual |
| 5a | How Terraform sources modules | hands-on | TF-007, TF-015 (local path only) | none | **PARTIAL** | Only ever `source = "./modules/..."`; registry/git sourcing never exercised (deliberately — offline) | Note the limitation in the lab's own text rather than leave it implicit; a written-analysis supplement could cover registry/git sourcing conceptually |
| 5b | Variable scope within modules | hands-on | TF-007, TF-015 | none | **FULL** | — | — |
| 5c | Use modules in configuration | hands-on | TF-007, TF-015, TF-032, TF-034 | none | **FULL** | — | — |
| 5d | Manage module versions | conceptual | none | none | **MISSING** | No lab touches a `version` constraint on a `module` block (only on `required_providers`) | A short written/syntax lab, same pattern as TF-027/031 |
| 6a | Describe the local backend | hands-on | TF-026 | none | **FULL** | — | — |
| 6b | Describe state locking | **conceptual** (HashiCorp's own baseline) | TF-028 | none | **FULL — exceeds baseline** | — | TF-028 provides genuine hands-on practice where HashiCorp expects only conceptual; worth noting as a strength, not a gap |
| 6c | Configure remote state via `backend` block | conceptual | TF-027 (written analysis + syntax-only block) | none | **CONCEPTUAL ONLY — matches HashiCorp's own intent exactly** | — | — |
| 6d | Manage drift and state | hands-on | TF-022, TF-023 | none | **FULL** | — | — |
| 7a | Import existing infrastructure | hands-on | TF-009 | none | **FULL** | — | — |
| 7b | Use the CLI to inspect state | hands-on | TF-004, TF-034 | none | **FULL** | — | — |
| 7c | Verbose logging (`TF_LOG`) | hands-on | none | none | **MISSING** | No lab sets or reads `TF_LOG`/`TF_LOG_PATH`, or discusses when to use verbose logging | A short troubleshooting lab: set `TF_LOG=TRACE`, capture output to a file, answer what it shows that `validate`/`plan` output does not |
| 8a | Use HCP Terraform to create infrastructure | conceptual | TF-031 (touches the general remote-run model) | none | **PARTIAL** | TF-031's analysis covers run models generally, not specifically "using HCP Terraform's own UI/workflow to create infra" | Low priority given the conceptual-only baseline; could add one more required section to TF-031's analysis |
| 8b | HCP collaboration/governance (teams, policy, registry) | conceptual | TF-031 (policy-check section) | none | **CONCEPTUAL ONLY — matches intent** | — | — |
| 8c | Organize HCP workspaces/projects | conceptual | TF-031 (names one workspace in its syntax exercise) | none | **PARTIAL** | TF-031's `cloud` block names a single workspace; does not address *projects* or multi-workspace organization | Add a `## Workspace and project organization` section to TF-031's analysis requirements |
| 8d | Configure/use HCP integration (`cloud` block, login, migrate) | conceptual | TF-031 (the whole second exercise) | none | **CONCEPTUAL ONLY — matches intent** | — | — |

## 3. Tally

| Status | Count | Objectives |
|---|---|---|
| FULL | 22 | 2a,2b,2c,2d,3a,3b,3c,3d,3e,3f,4a,4b,4c,4d,4e,4f,4g,5b,5c,6a,6b,6d,7a,7b *(24 — see note)* |
| PARTIAL | 6 | 3g, 4h, 5a, 8a, 8c |
| CONCEPTUAL ONLY (matches HashiCorp's own intent) | 3 | 6c, 8b, 8d |
| MISSING | 5 | 1a, 1b, 1c, 5d, 7c |

*Note: the table above lists 24 FULL rows (2a,2b,2c,2d,3a,3b,3c,3d,3e,3f,4a,4b,4c,4d,4e,4f,4g,5b,5c,6a,6b,6d,7a,7b = 24), 6 PARTIAL
(3g,4h,5a,8a,8c = 5 — recount: 3g,4h,5a,8a,8c is 5 entries), 3 CONCEPTUAL ONLY, 5 MISSING. 24+5+3+5 = 37, confirmed against the
official objective count.*

## 4. What the five MISSING objectives have in common

All five (1a, 1b, 1c, 5d, 7c) are cases where **no lab, no study unit, and
no question exists on this branch at all** — not "covered conceptually
but not hands-on," genuinely absent. Three of five (1a–1c) are
HashiCorp's own `conceptual` classification, meaning a short written
lab (TF-027/031's pattern) would close them completely without needing
any new capability. 5d and 7c are small, bounded, hands-on-feasible gaps
(a `module` block version constraint; `TF_LOG` usage) that the current
35-lab curriculum simply never happened to exercise.

## 5. Recommendation

Closing 1a/1b/1c/5d/7c and upgrading the five PARTIAL objectives is a
small, well-scoped next wave — five new short labs plus two small
additions to existing labs (TF-020 for 4h's ephemeral-values half, TF-031
for 8a/8c's missing sections) — not a restructuring of the curriculum.
None of it requires a new verifier capability.
