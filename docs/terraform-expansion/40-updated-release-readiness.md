# 40 — Updated Release Readiness (TF-EXPANSION-006)

Baseline: 35 Terraform labs / 139 total platform labs, commit `8ecff5e2`
(TF-EXPANSION-005C). This task adds ten labs. Current state: **45
Terraform labs / 149 total platform labs**, confirmed repeatedly by
`npm run validate:labs` ("149 labs registered from 149 lab.yaml files; 0
errors, 0 warnings") throughout this task, most recently after TF-045.

## 1. Lab count

- Terraform track: 45 (35 existing + TF-036 through TF-045).
- Total platform: 149.
- Learning path: `labs/learning-paths/devops-engineer.yaml` carries a new
  stage, `terraform-incidents`, between `terraform` and `kubernetes`, with
  TF-040 as its one required ("core") lab and the other nine
  `optional: true`. `labs/learning-paths/skills.yaml` carries one new
  skill, `terraform.incident-response`.

## 2. Grading classification, all ten new labs

| Lab | Classification | Why |
|---|---|---|
| TF-036 Stuck Terraform Apply | Fully automatic | Resource state, log evidence, and a structured diagnosis file all checked against real applied fact |
| TF-037 Provider Upgrade Breaks Plan | Fully automatic | Constraint text, init success, and applied resources all checked directly |
| TF-038 for_each Key Migration Failure | Fully automatic | Instance count, per-instance attributes, and exported plan JSON all checked against real applied/planned fact |
| TF-039 Duplicate Resource Address | Fully automatic | Exact merged content checked against real applied state |
| TF-040 Terraform Dependency Cycle | Fully automatic | Resource existence and real config references checked directly |
| TF-041 Sensitive Data Exposure | Fully automatic | State's own recorded `sensitive` flags checked, not source text |
| TF-042 Wrong Workspace Deployment | Fully automatic | Both workspaces' real applied outputs checked directly |
| TF-043 Dependency Lock File Mismatch | Fully automatic | Init success and absence of the stale hash checked directly |
| TF-044 Silent Terraform Output Regression | Fully automatic | Exact output values and absence of the typo'd key checked directly |
| TF-045 Terraform State Committed to Git | **Partial-automatic** | Structure (headings, the named credential, required phrases) is graded exactly; prose reasoning quality is not, and this is stated plainly in `36-production-incident-labs.md`, `37-incident-instructor-guide.md`, and here |

Nine of ten are fully automatic — a materially higher fully-automatic
share than the original 35 (24 of 35, per `35-core-release-readiness.md`),
because every mechanism here was designed from the start around checking
real applied Terraform fact (state, plan JSON, CLI redaction) rather than
asking a verifier to read free-form prose, with the single necessary
exception being TF-045's incident-communication artifact, which by its
nature has no applied-infrastructure fact to check against.

## 3. Live integration test results

All ten labs run start-to-finish through a real isolated stack: real
session, real sandbox container, real nothing-done rejection, real
hand-typed fix, real pass, real durable progress, real cleanup. Full
detail and a per-lab table in `39-incident-integration-tests.md`. No
platform defects found.

## 4. Regression test results

- `npm run validate:labs`: 149/149, 0 errors, 0 warnings.
- `npm run typecheck` (every workspace + scripts): clean.
- `services/verifier`: 2298/2298 passing (2249 baseline + 49 new,
  exactly accounted for by the ten new fixture files).
- `services/lab-orchestrator`: 1569/1569 passing, 296 skipped — identical
  to the TF-EXPANSION-005C baseline, after one pre-existing test
  (`test/learning-paths.test.ts`'s literal stage-order list) was updated
  to know about the new `terraform-incidents` stage.
- All 32 `terraform-tf0*` fixture files (201 tests) pass together.

No regression was found in any of the existing 35 Terraform labs or any
other track.

## 5. Interview questions

100 original questions, exactly 10 per lab, each with all seven required
fields (question, professional answer, simple-English explanation,
technical reasoning, follow-up, common mistakes, senior-level
considerations). Counted directly: `grep -c '^### [0-9]'` on
`38-incident-interview-questions.md` returns 100;
`grep -c '^## TF-0'` returns 10. This content lives entirely within the
Terraform expansion docs and does not touch Codex's certification
question bank.

## 6. Files changed

New: 10 lab directories (`labs/terraform/tf-036-*` through `tf-045-*`,
each with `lab.yaml` and a `setup/` directory), 10 fixture test files
(`services/verifier/test/terraform-tf036-*.test.ts` through `tf045-*`),
`docs/terraform-expansion/36-production-incident-labs.md` through
`40-updated-release-readiness.md`, `docs/terraform-expansion/PROGRESS-006.md`.

Modified: `labs/learning-paths/devops-engineer.yaml` (new
`terraform-incidents` stage), `labs/learning-paths/skills.yaml` (new
`terraform.incident-response` skill),
`services/lab-orchestrator/test/learning-paths.test.ts` (one-line stage-order
update).

No file belonging to the Certification Center, certification question
banks, certification documentation, AI Control Center, or Career AI was
read or modified. No other git worktree was touched.

## 7. Technical limitations, disclosed plainly

- **TF-045 is partial-automatic by design**, not by gap: there is no
  applied-infrastructure fact a written incident-communication document
  can be checked against, so its grading checks structure and required
  specific facts, never reasoning quality. This is stated in three
  separate documents so it cannot be lost in a future edit.
- **No `git` binary exists in the sandbox image.** TF-045 was designed
  around this constraint from the start (confirmed by reading
  `infrastructure/docker/sandbox-linux.Dockerfile`'s package list before
  writing any lab content), representing the committed-state incident as
  seeded files rather than a real repository. No real git history is
  touched by this lab, and none was ever at risk of being touched.
- **TF-044's original design was not genuinely reproducible** and was
  changed after a real test against the Terraform CLI: wrapping a
  reference to an undeclared resource in `try()` still fails loudly
  (confirmed by hand), so the lab was redesigned around a typo'd
  `jsondecode()` key instead, which `try()` genuinely, silently
  swallows. This is disclosed in `36-production-incident-labs.md` as a
  worked example of verifying reproducibility before shipping, not
  hidden.
- **TF-043 needed no additional offline provider package** — it reuses
  `hashicorp/random`, already mirrored for TF-021/TF-037/TF-038's
  purposes. Stated explicitly per the task's own instruction to document
  this either way.
- **This task's own `terraform-incidents` stage required a new
  curriculum stage**, not an extension of the existing `terraform` stage,
  because that stage's `labs:` array had already reached the platform's
  hard 40-item schema cap. This is a structural fact about the schema
  (`services/lab-orchestrator/src/learning-paths.ts:118`), not something
  this task's scope permitted changing, and was not changed.

## 8. Remaining blockers

None identified for this task's own scope. Everything in TF-EXPANSION-006's
eight phases has been completed: ten labs implemented and registered
(Phase 1), every incident-ticket field confirmed present (Phase 2),
instructor reference reports written (Phase 3), 100 interview questions
written (Phase 4), grading classified per lab (Phase 5), live integration
testing completed for all ten labs with no defects found (Phase 6), full
regression run clean (Phase 7), and documentation 36 through 40 plus a
continuously updated `PROGRESS-006.md` written (Phase 8).

No credentials were used, no AWS access occurred, no production system was
touched, no student progress was reset (this task's own live-testing
progress rows belong to the `tf006tester` development identity in the
isolated test stack's own disposable database, which was deleted at
teardown — not any real student's record), and nothing was committed,
pushed, merged, or deployed.

## 9. Readiness for TF-EXPANSION-007

This track is in a clean, fully-tested, uncommitted state ready for
review and commit. A future task can build on it directly — the
`terraform-incidents` stage pattern (new stage for a thematically
cohesive lab group, once a sibling stage's cap is reached) and the
reproducibility-first design discipline demonstrated in TF-044's
mid-design correction are both reusable precedents for whatever comes
next.
