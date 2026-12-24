# 45 — Final Regression Report (TF-EXPANSION-007, Phase 4)

All numbers below are from runs executed in this task, after TF-046
through TF-050 were implemented, immediately before writing this report.
None are carried forward from an earlier task without being re-run.

## 1. Catalog validation

```
npm run validate:labs
154 labs registered from 154 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

50 of the 154 are Terraform (`ls -d labs/terraform/*/ | wc -l` → 50).

## 2. TypeScript checks

`npm run typecheck` — every workspace (`api`, `web`,
`lab-orchestrator`, `observability`, `progress`, `sandboxd`, `terminal`,
`verifier`, `test-support`, `e2e`) plus `scripts` — clean, no errors.

## 3. Verifier regression

```
cd services/verifier && npx vitest run --no-file-parallelism
Test Files  140 passed (140)
     Tests  2323 passed (2323)
```

2323 = 2298 (the TF-EXPANSION-006A baseline) + 25 new. The 25 are exactly
accounted for: TF-046 (4) + TF-047 (5) + TF-048 (4) + TF-049 (5) + TF-050
(7) = 25.

## 4. Orchestrator regression

```
cd services/lab-orchestrator && npx vitest run --no-file-parallelism
Test Files  84 passed | 22 skipped (106)
     Tests  1569 passed | 296 skipped (1865)
```

Identical pass/skip counts to the TF-EXPANSION-006A baseline — no
regression anywhere else in the platform. One pre-existing test needed a
one-line update: `test/learning-paths.test.ts`'s literal expected stage
order did not yet know about the new `terraform-interview-challenges`
stage; fixed by inserting it after `terraform-incidents`, matching the
real shipped order.

## 5. New-laboratory fixture tests — positive and negative, reviewed individually

All five new fixture files, run together:

```
npx vitest run services/verifier/test/terraform-tf0 --no-file-parallelism
Test Files  37 passed (37)
     Tests  226 passed (226)
```

(37 Terraform fixture files total now exist; 226 = 201 pre-existing + 25
new.)

Each new lab's fixture file was reviewed for both a reference-solution
pass case and multiple distinct negative cases:

| Lab | Positive case | Negative cases |
|---|---|---|
| TF-046 | Reference refactor, zero churn | Refactor never performed; new resource added without removing the old blocks (catches "add alongside" shortcuts); filename-only submission |
| TF-047 | Import preserved, drift reconciled | Import never performed (value regenerated); resource still missing from state; drift never reconciled; filename-only submission |
| TF-048 | Three correct per-environment manifests | Module never called for one environment; module hardcodes an environment internally (even when the output happens to be right — caught independently of the outcome check); filename-only submission |
| TF-049 | Current configuration genuinely applied | Stale plan applied blindly (the incident itself); review never written; vague review missing the specific failure-mode vocabulary; filename-only submission |
| TF-050 | Every deliverable complete | Environment input never validated; `database_password` never marked sensitive; wrong replica count published; stakeholder summary leaks jargon; answers missing specific correct vocabulary; filename-only submission |

## 6. Live isolated sandbox testing — distinguished explicitly from fixture testing

**Fixture tests** (§5 above) run entirely in-process against a
hand-authored `SandboxPort` — the test author controls every file and
every byte of "state" the verifier reads. They prove the verifier's
*logic* is correct against inputs the author chose, including inputs
designed to catch a specific wrong submission shape.

**Live sandbox testing** is a different, additional claim: that the
whole chain — session creation, the lab's *real* seeded starter files, a
*real* `terraform init`/`apply`/`import`/`plan` cycle inside a real,
unmodified `jumptotech/lab-terraform:latest` container, the real
`/check` endpoint reading the real resulting state, real progress
persistence, and real session/container cleanup — actually works
end to end, with nothing about the "state" under the verifier's control
at test-authoring time.

An isolated stack was brought up for this
(`COMPOSE_PROJECT_NAME=jtt-007-final-five`, ports 55470/44180/44181/33180,
`docker-compose.runtime.yml` layered on to enable
`TERRAFORM_PROVIDER_ENABLED` against the image unmodified). All five new
labs were run start-to-finish:

| Lab | Nothing-done → rejected | Genuine fix → passed |
|---|---|---|
| TF-046 | 11/11 fail | 11/11 pass |
| TF-047 | 10/10 fail (after the fix in §7 below) | 10/10 pass |
| TF-048 | 11/11 fail | 12/12 pass |
| TF-049 | 7/7 fail | 7/7 pass |
| TF-050 | 18/18 fail | 18/18 pass |

Every fix was typed and executed by hand inside the real container —
never pre-fabricated. `GET /api/me/progress` confirmed `overall.completed`
0 → 5 and all five `TF-046`–`TF-050` entries `COMPLETED`.
`docker ps --filter name=jtt-lab-` showed zero containers remaining after
every `DELETE`. The two unrelated projects already running on this
machine (`jumptotech-career-ai`, `career-ai-beta-test`) were confirmed
unaffected before, during, and after this work.

## 7. A real grading-integrity defect found by live testing, not by the fixture suite

TF-047's first version graded drift reconciliation with
`terraform_resource_attribute_equals`, reading the *state's* own
recorded `content` attribute for `local_file.service_config`. Against a
real live session, this check **passed with nothing done at all** — the
pre-seeded state's `content` attribute already said the
post-reconciliation value, because the actual drift in this lab's design
is between the real file on disk and state, never between state and
configuration. The fixture test did not catch this because the fixture
test's author (this task) also authored the fixture's "state," and had
made the identical, consistent choice there.

This is exactly the kind of gap live testing exists to catch and fixture
testing structurally cannot: a fixture test can only be as honest as the
inputs its author imagined, and the author had the same blind spot in
both places. Fixed by replacing the check with a direct `file_content`
read of the real `service-config.json` file, which only changes once the
student has actually run `terraform apply`. Confirmed fixed both in the
fixture suite (re-run, 5/5 passing) and live (re-run after an `api`
container restart to pick up the corrected `lab.yaml` from the bind
mount — the running API had cached the catalog from before the edit;
restarting is how a bind-mounted lab change is picked up without a full
image rebuild).

## 8. TF-009 regression — rechecked, none found, again

Per this task's Phase 4 instruction to recheck the regression first
investigated in TF-EXPANSION-006A (`41-tf009-regression-investigation.md`):

- Fixture test re-run fresh: `terraform-tf009-import-recovery.test.ts`,
  16/16 passing.
- `git log -2 --oneline -- labs/terraform/tf-009-import-state/` still
  shows only commit `40af4525`, long before this task's branch — no
  change, no new commit, no regression introduced by this task's own
  work.
- `git diff --stat` against TF-009's own files and its fixture test
  returns empty — nothing in this task touched it.

The finding is unchanged from TF-EXPANSION-006A: **no TF-009 regression
exists, in this task's work or in any prior report accessible to this
task.**

## 9. TF-014 deployment requirements — reviewed, status unchanged

Per this task's Phase 4 instruction to review TF-014's deployment
requirements: confirmed directly, by running a shell inside the
currently-pulled `jumptotech/lab-terraform:latest` image, that its
provider mirror contains only `hashicorp/local` and `hashicorp/random`:

```
docker run --rm jumptotech/lab-terraform:latest sh -c \
  'find /opt/terraform/mirror -maxdepth 4 -type d'
/opt/terraform/mirror
/opt/terraform/mirror/registry.terraform.io
/opt/terraform/mirror/registry.terraform.io/hashicorp
/opt/terraform/mirror/registry.terraform.io/hashicorp/local
/opt/terraform/mirror/registry.terraform.io/hashicorp/random
```

No `kubernetes` directory. TF-014's own `lab.yaml` requires the
`hashicorp/kubernetes` provider, which the Dockerfile
(`infrastructure/docker/sandbox-terraform.Dockerfile`) already knows how
to mirror — but the shared `:latest` *tag* was built before that change
reached it (`docker inspect` shows it created 2026-12-13). TF-014 remains
exactly as documented in `35-core-release-readiness.md`: **lab content
correct, deployment blocked on a one-step image rebuild and republish
this task did not perform**, per the explicit restriction against
modifying shared image tags. None of TF-046–050 use the `kubernetes`
provider, so this does not affect any new lab.

## 10. Documented grading limitations, in full

Carried forward, unchanged: TF-011, TF-014, TF-022, TF-024, TF-028,
TF-029, TF-030 each rely on a self-reported exported artifact for part of
their grading, for the specific, individually-documented reasons in
`35-core-release-readiness.md` §2. TF-027 and TF-031 are written
concept-only labs by design.

New in this task: **TF-050** is classified **P**, for the same honest
reason TF-045 was — its `ANSWERS.md`, `DECISIONS.md`, and
`STAKEHOLDER-SUMMARY.md` checks verify the presence of required
structure and specific required facts (the correct vocabulary for each
of the three technical questions, the absence of specific jargon terms),
never the quality of the reasoning behind them. This is stated here
plainly, not discovered later: see `43-final-five-labs.md` and
`46-interview-readiness.md` for how this shapes what TF-050 can and
cannot be claimed to certify.

## 11. Summary

Zero regressions in the existing 45 Terraform labs or any other track.
Five new labs, all fully fixture-tested (positive and negative) and all
fully live-sandbox-tested, with one real grading-integrity defect found
and fixed during live testing — a genuine, disclosed finding, not a
claim of a defect-free pass. TF-009 remains regression-free on
re-investigation. TF-014 remains deployment-blocked, unchanged, for a
reason unrelated to this task's own work.
