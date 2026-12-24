# TF-EXPANSION-006 — Progress Checkpoint

Updated after each lab. Baseline: commit `8ecff5e2`, 35 Terraform labs /
139 total. Target: 45 Terraform labs / 149 total.

| Lab | Status | Grading classification | Fixture tested | Live API tested |
|---|---|---|---|---|
| TF-036 Stuck Apply | Implemented | Fully automatic | 6/6 pass | Pending batch |
| TF-037 Provider Upgrade | Implemented | Fully automatic | 5/5 pass | Pending batch |
| TF-038 for_each Key Migration | Implemented | Fully automatic | 5/5 pass | Pending batch |
| TF-039 Duplicate Resource Address | Implemented | Fully automatic | 4/4 pass | Pending batch |
| TF-040 Dependency Cycle | Implemented | Fully automatic | 5/5 pass | Pending batch |
| TF-041 Sensitive Data Exposure | Implemented | Fully automatic | 6/6 pass | Pending batch |
| — Note: TF-036-045 moved to a new learning-path stage "terraform-incidents" (the terraform stage's labs: array hit its 40-item schema cap) | | | | |
| TF-042 Wrong Workspace Deployment | Implemented | Fully automatic | 5/5 pass | Pending batch |
| TF-043 Lock File Mismatch | Implemented | Fully automatic | 4/4 pass | Pending batch |
| TF-044 Silent Output Regression | Implemented | Fully automatic | 4/4 pass | Pending batch |
| TF-045 State Committed to Git | Implemented | Partial-automatic (structure graded; prose quality is not) | 5/5 pass | Pending batch |

## Phase 7 (partial) — regression run after all ten labs

Run after TF-045 landed:

- `npm run validate:labs`: 149 labs registered from 149 lab.yaml files, 0 errors, 0 warnings.
- `npm run typecheck` (all workspaces + scripts): clean.
- `services/verifier` test suite: 135 files, 2298/2298 passing (was 2249 on
  the TF-EXPANSION-005C baseline; +49 is exactly the ten new labs' fixture
  tests: 6+5+5+4+5+6+5+4+4+5).
- `services/lab-orchestrator` test suite: 1 pre-existing test needed a
  one-line update (`test/learning-paths.test.ts`'s literal stage-order
  list did not yet know about the new `terraform-incidents` stage) — fixed
  by inserting it between `terraform` and `kubernetes`, matching the real
  shipped order. After that fix: 1569/1569 passing, 296 skipped — identical
  counts to the TF-EXPANSION-005C baseline, confirming no regression in any
  of the existing 35 Terraform labs or any other track.
- All 32 `terraform-tf0*` fixture files (201 tests) pass together with
  `--no-file-parallelism`.

## Phase 6 — live integration testing, all ten labs, through the real platform

An isolated stack was brought up under `COMPOSE_PROJECT_NAME=jtt-006-incidents`
(postgres 55460, api 44160, terminal 44161, web 33160), its own Docker
network and volume, using `docker-compose.runtime.yml` as an overlay to
enable `TERRAFORM_PROVIDER_ENABLED` against `jumptotech/lab-terraform:latest`
unmodified — no image rebuild was needed, since none of the ten labs need a
provider not already in the mirror. A placeholder
`infrastructure/kind/generated/kubeconfig-internal.yaml` was created (no
kind cluster is needed for the Terraform track) and removed, along with the
generated `.env`, at teardown. The two unrelated running projects
(`jumptotech-career-ai`, `career-ai-beta-test`) were confirmed unaffected
throughout and after teardown.

All ten labs — every one of TF-036 through TF-045 — were run for real
through `POST /api/labs/:id/start` → a real, nothing-done `/check` (every
check genuinely failed) → a genuine fix applied by hand inside the real
sandbox container via `docker exec` (never pre-fabricated: TF-038's
destructive-replacement plan, TF-040's real Cycle-avoidance, TF-041's real
`<sensitive>` CLI redaction, TF-042's real `terraform plan` showing the
exact staging→production value transition, and TF-043's real checksum
regeneration were all observed directly in command output, not inferred) →
a second real `/check` (every lab: **LAB PASSED**, every check `pass`) →
confirmed via `GET /api/me/progress` (`overall.completed` 0→10,
`TF-036`...`TF-045` all `COMPLETED`) → `DELETE` on every session, confirmed
via `docker ps` that all ten sandbox containers were actually removed (0
`jtt-lab-*` containers remaining).

| Lab | Nothing-done → rejected | Genuine fix → passed |
|---|---|---|
| TF-036 | 11/11 fail | 11/11 pass |
| TF-037 | 7/7 fail | 7/7 pass |
| TF-038 | 8/8 fail | 8/8 pass |
| TF-039 | 3/3 fail | 3/3 pass |
| TF-040 | 5/5 fail | 5/5 pass |
| TF-041 | 9/9 fail | 9/9 pass |
| TF-042 | 9/9 fail | 9/9 pass |
| TF-043 | 3/3 fail | 3/3 pass |
| TF-044 | 4/4 fail | 4/4 pass |
| TF-045 | 14/14 fail | 14/14 pass |

No platform defects were found during this run (contrast
TF-EXPANSION-005A, which found two). Full detail in
`39-incident-integration-tests.md`.

## Phase 1 status: all ten labs implemented

`npm run validate:labs` reports 149 labs registered from 149 lab.yaml
files, 0 errors, 0 warnings, as of this checkpoint — the 45 Terraform /
149 total platform target is reached. Remaining work is Phases 2
(incident-ticket field audit), 3 (formal incident-report exercises +
instructor reference reports), 4 (100 interview questions), 5 (final
grading-classification writeup), 6 (live integration testing through
the isolated platform — not yet done for any of TF-036-045, only
fixture-level verifier testing so far), 7 (full regression across
verifier/orchestrator/TypeScript/catalog/learning-path), and 8 (docs
36-40).

## Notes

- `labs/terraform/` IDs TF-036 through TF-045 are new this task; none
  exist yet on the baseline.
- Design followed: `docs/terraform-expansion/22-advanced-labs-design.md`
  §1 (this task's own ten descriptions match it closely).
- TF-042 does not need a new verifier capability: TF-019 already proved
  `dir:` can point directly at `terraform.tfstate.d/<workspace>`, which
  is exactly what workspace-scoped grading needs.
- Interview questions (10/lab, 100 total) tracked in doc 38, written
  after each lab's lab.yaml is implemented and tested, not in advance.

## TF-EXPANSION-006A — final engineering review checkpoint

Re-ran, fresh, immediately before committing: `validate:labs` (149/0),
`typecheck` (clean, all workspaces), `services/verifier` full suite
(2298/2298), `services/lab-orchestrator` full suite (1569/1569, 296
skipped), all 32 `terraform-tf0*` fixture files (201/201). Re-confirmed
live, in a second fresh isolated stack (`jtt-006a-recheck`): TF-044's
silent-regression mechanism (`manifest_replicas` read `0` before the fix,
`3` after, in real CLI output) and TF-045's no-`git` claim (`which git`
exit 1 inside a real sandbox container) and its full 14/14 pass. Both
re-checks matched doc 36/37/39's existing claims exactly — no
inaccuracy found. Investigated a "previously reported TF-009 regression"
per the task's own instruction: found none, anywhere (docs, git history,
or a fresh 16/16 test run) — recorded as a genuine negative finding in
`41-tf009-regression-investigation.md`, not fabricated.

**One real pre-commit defect found and fixed:** `labs/terraform/tf-042-*/setup/terraform.tfstate.d/{production,staging}/terraform.tfstate`
and `labs/terraform/tf-045-*/setup/terraform.tfstate` are synthetic,
intentionally-committed fixture files, but the repository's root
`.gitignore` (`*.tfstate`, `*.tfstate.*`) silently excluded them from
`git add -A` — a plain commit would have shipped TF-042 and TF-045
without their own required state fixtures. Caught by diffing `git add -A
-n`'s file list against `find … -type f` before staging. Fixed with
`git add -f`, following the exact precedent already set by
`labs/terraform/tf-026-local-backend/setup/terraform.tfstate` (confirmed
tracked in `git ls-files`). `git diff --cached --check`: clean. No
unrelated file, credential, real AWS key, or stray `.env`/generated
artifact found staged.
