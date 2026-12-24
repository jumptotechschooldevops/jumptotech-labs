# 44 — Complete 50-Lab Terraform Curriculum Matrix

Grading key: **F**ully automatically graded; **P**artially (relies on a
self-reported exported artifact, or — for TF-045/TF-050 — on written
prose whose structure and required facts are checked exactly, but whose
reasoning quality is not); **W**ritten conceptual exercise (never
executes).

TF-001 through TF-035's rows are carried forward unchanged from
`35-core-release-readiness.md` §2 (re-confirmed in this task: `npm run
validate:labs` still reports all 35 present and correct, and the full
verifier suite still passes 2298 of the pre-TF-046-050 total). TF-036
through TF-050's rows are new to this document.

| Order | Lab | Title | Topic | Grading | Stage |
|---|---|---|---|---|---|
| 1 | TF-001 | Terraform Init, Plan & Apply | workflow | F | terraform |
| 2 | TF-011 | Reading and Saving an Execution Plan | workflow | P | terraform |
| 3 | TF-012 | Destroying Infrastructure Safely | workflow | F | terraform |
| 5 | TF-002 | Variables and Input Values | variables | F | terraform |
| 6 | TF-003 | Outputs and Exposed Values | outputs | F | terraform |
| 9 | TF-004 | Terraform State | state | F | terraform |
| 10 | TF-005 | Multiple Resources and Dependencies | dependencies | F | terraform |
| 11 | TF-016 | Explicit Dependencies with depends_on | dependencies | F | terraform |
| 12 | TF-006 | Local Values and Data Sources | expressions | F | terraform |
| 13 | TF-017 | Complex Types | types | F | terraform |
| 14 | TF-018 | Expressions and Functions | expressions | F | terraform |
| 15 | TF-009 | Importing Existing Resources | state | F | terraform |
| 16 | TF-007 | Building a Reusable Module | modules | F | terraform |
| 17 | TF-008 | Resource Lifecycle Rules | lifecycle | F | terraform |
| 18 | TF-010 | Troubleshooting a Broken Configuration | troubleshooting | F | terraform |
| 19 | TF-013 | Count and for_each | meta-arguments | F | terraform |
| 20 | TF-019 | Multiple Environments with tfvars and Workspaces | environments | F | terraform |
| 21 | TF-020 | Sensitive Variables and Outputs | sensitive-data | F | terraform |
| 22 | TF-021 | Provider and Terraform Version Constraints | versions | F | terraform |
| 23 | TF-025 | Custom Conditions | conditions | F | terraform |
| 24 | TF-026 | The Local Backend | backends | F | terraform |
| 25 | TF-022 | Safe Refactoring with moved Blocks | refactoring | P | terraform |
| 26 | TF-023 | Detecting and Reconciling Infrastructure Drift | drift | F | terraform |
| 27 | TF-024 | Automated Testing with terraform test | testing | P | terraform |
| 28 | TF-015 | Module Composition: Calling a Module from a Module | modules | F | terraform |
| 29 | TF-014 | Dynamic Blocks | expressions | P | terraform (**blocked on shared `:latest` image deployment — see 45§6**) |
| 30 | TF-029 | Terraform in a CI/CD Pipeline | cicd | P | terraform |
| 31 | TF-030 | Provisioners, local-exec, and Why to Avoid Them | provisioners | P | terraform |
| 32 | TF-031 | HCP Terraform and Remote Operations: Concepts | concepts | W | terraform |
| 33 | TF-032 | Capstone: Build a Three-Tier Local Environment | capstone | F | terraform |
| 34 | TF-033 | Capstone: Diagnose and Ship Under Time Pressure | capstone | F | terraform |
| 35 | TF-034 | Capstone: Refactor a Legacy Configuration | capstone | F | terraform |
| 36 | TF-027 | Remote Backends and State Sharing | backends | W | terraform |
| 37 | TF-028 | State Locking and Concurrent Apply Safety | state | P | terraform |
| 38 | TF-035 | Capstone: On-Call Incident — Drift, Contention, and a Broken Pipeline | capstone | F | terraform |
| 39 | TF-036 | Incident: Stuck Terraform Apply | troubleshooting | F | terraform-incidents |
| 40 | TF-037 | Incident: Provider Upgrade Breaks Plan | versions | F | terraform-incidents |
| 41 | TF-038 | Incident: for_each Key Migration Failure | meta-arguments | F | terraform-incidents |
| 42 | TF-039 | Incident: Duplicate Resource Address | troubleshooting | F | terraform-incidents |
| 43 | TF-040 | Incident: Terraform Dependency Cycle | resources | F | terraform-incidents |
| 44 | TF-041 | Incident: Sensitive Data Exposure | sensitive-data | F | terraform-incidents |
| 45 | TF-042 | Incident: Wrong Workspace Deployment | environments | F | terraform-incidents |
| 46 | TF-043 | Incident: Dependency Lock File Mismatch | versions | F | terraform-incidents |
| 47 | TF-044 | Incident: Silent Terraform Output Regression | outputs | F | terraform-incidents |
| 48 | TF-045 | Incident: Terraform State Committed to Git | state | P | terraform-incidents |
| 49 | TF-046 | Interview Challenge: Terraform Infrastructure Refactoring | refactoring | F | terraform-interview-challenges |
| 50 | TF-047 | Interview Challenge: State Recovery and Drift Investigation | state | F | terraform-interview-challenges |
| 51 | TF-048 | Interview Challenge: Reusable Multi-Environment Modules | modules | F | terraform-interview-challenges |
| 52 | TF-049 | Interview Challenge: Production Deployment Troubleshooting | workflow | F | terraform-interview-challenges |
| 53 | TF-050 | Senior DevOps Terraform Interview Challenge | capstone | P | terraform-interview-challenges |

## Tally

- **50 Terraform labs total**, confirmed by directory count
  (`ls -d labs/terraform/*/ | wc -l` = 50) and by catalog validation
  (154 labs registered platform-wide, 0 errors).
- Grading: **39 F**, **9 P**, **2 W** = 50.
  - P includes TF-011, TF-014, TF-022, TF-024, TF-028, TF-029, TF-030,
    TF-045 and TF-050.
  - Of the 2 W: both (TF-027, TF-031) are by design — concept-only labs
    that never execute, carried forward unchanged.
- **1 lab (TF-014) is deployment-blocked**, unchanged from every prior
  audit: its content is correct and was proven to pass 9/9 against an
  independently-built candidate image with the `kubernetes` provider
  mirrored, but the shared `jumptotech/lab-terraform:latest` tag running
  today still only mirrors `local` and `random` — confirmed directly in
  this task (`45-final-regression-report.md` §6).

## Three stages, one track

`terraform` (the original 35) → `terraform-incidents` (TF-036–045,
production incident response) → `terraform-interview-challenges`
(TF-046–050, independent technical interview format) — all three inside
the `devops-engineer` learning path, in that order, confirmed by
`services/lab-orchestrator/test/learning-paths.test.ts`'s literal
stage-order assertion.
