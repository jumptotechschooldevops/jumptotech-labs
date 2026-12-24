# TF-EXPANSION-004 — Test Report

All commands below were actually run in this worktree on
`feat/terraform-labs-expansion`. Output is reproduced, not summarized from
memory. Nothing was committed, pushed, or deployed. Test kinds are kept
explicitly distinct, per the task's instruction:

- **Fixture-based verifier tests** — `verifyLab()` against embedded
  state/config strings, built from genuine CLI output.
- **Live container tests** — the real `jumptotech/lab-terraform:latest`
  image, isolated containers, real `init`/`apply`/`plan`/`test` runs.
- **Full student-facing end-to-end tests** — session creation through the
  API, terminal attach, grading endpoint. **Not performed** — same
  judgment call as TF-EXPANSION-002/003: unsafe to stand up alongside this
  machine's other concurrent sessions sharing ports and containers.

## 1. Baseline (Phase 0)

```
$ npx vitest run --root services/verifier         → 2138/2138
$ npx vitest run --root services/lab-orchestrator → 1567 passed / 296 skipped
$ npm run validate:labs                           → 121 labs, 0 errors
$ npm run typecheck --workspace=services/verifier        → clean
$ npm run typecheck --workspace=services/lab-orchestrator → clean
```

## 2. Provider schema inspection (Phase 0, for TF-014)

```
$ terraform providers schema -json | <parsed for block_types>
local_file            -> block_types: NONE
local_sensitive_file  -> block_types: NONE
random_bytes/id/integer/password/pet/shuffle/string/uuid -> block_types: NONE (all)
terraform_data (builtin) -> block_types: NONE
```

## 3. The terraform_state_absent bug — found and fixed

```
$ npx vitest run --root services/verifier test/terraform-tf022-moved-blocks.test.ts
 ❯ TF-022 — reference (genuine zero-destruction migration) (1)
   × passes every check against the genuine post-migration state and plan JSON
AssertionError: expected [...] to deeply equal []
- []
+ [
+   { "detail": "'local_file.app_manifest' is still in the Terraform state with 1 instance", ... },
+   ... (3 total)
+ ]
```

Root cause: `terraform_state_absent`'s address match compared only
`type`+`name`, never `module` — so a correctly-migrated module-scoped
resource sharing the old root's type/name was reported as "still present."
Fixed by adding an optional `module` field (`requirements.ts` +
`terraform.ts`), re-run:

```
$ npx vitest run --root services/verifier test/terraform-tf022-moved-blocks.test.ts
 Test Files  1 passed (1)
      Tests  8 passed (8)

$ npx vitest run --root services/verifier test/terraform-state-absent.test.ts
 Test Files  1 passed (1)
      Tests  24 passed (24)   # unchanged — confirms the fix is backward compatible
```

## 4. The catalog-security regression — found and fixed

```
$ npx vitest run --root services/lab-orchestrator
 FAIL  test/lab-catalog.test.ts > ... never exposes requirements, setup manifests, or reset policy
AssertionError: expected '...' not to contain 'requirements'
```

Root cause: TF-021's `task.summary` used the ordinary English word
"requirements" ("Write the missing provider and Terraform version
requirements..."), which a pre-existing security test flags because the
same substring would also flag an actual field-name leak. Fixed by
rewording the summary (no change in meaning). Re-run:

```
$ npx vitest run --root services/lab-orchestrator test/lab-catalog.test.ts
 Test Files  1 passed (1)
      Tests  65 passed (65)
```

## 5. Fixture-based verifier tests, per lab

```
$ npx vitest run --root services/verifier test/terraform-tf013-count-foreach.test.ts
 Tests  6 passed (6)
$ npx vitest run --root services/verifier test/terraform-tf019-multi-environment.test.ts
 Tests  5 passed (5)
$ npx vitest run --root services/verifier test/terraform-tf020-sensitive-values.test.ts
 Tests  7 passed (7)
$ npx vitest run --root services/verifier test/terraform-tf021-provider-versions.test.ts
 Tests  7 passed (7)
$ npx vitest run --root services/verifier test/terraform-tf022-moved-blocks.test.ts
 Tests  8 passed (8)
$ npx vitest run --root services/verifier test/terraform-tf023-drift.test.ts
 Tests  4 passed (4)
$ npx vitest run --root services/verifier test/terraform-tf024-terraform-test.test.ts
 Tests  6 passed (6)
```

**43 new tests, 0 failures**, each covering: genuine reference-solution
pass, plus lab-specific negatives (duplicated resources for TF-013;
last-applied-is-not-proof for TF-019; missing/mismatched sensitive
declarations for TF-020; relevant-keywords-in-comments and incompatible
constraints for TF-021; missing/wrong moved blocks and recreation-not-move
for TF-022; unreconciled drift for TF-023; meaningless always-true
assertions and missing expect_failures for TF-024) — and, for every lab, a
filename-only submission failing every state-/config-based check.

## 6. Live sandbox tests, per lab

All run in isolated containers (`tf-exp004-<lab>-test`), `--network none`,
as `student`, offline mirror only; `jumptotech/lab-terraform:latest`
**confirmed unchanged** (`c670ba698602`, 2026-12-13) before and after.

```
TF-013: real apply (3 cache nodes + 4 app configs) → graded 13/13 PASS
TF-019: real `workspace new` x3 + apply x3 (dev/stage/prod) → graded 13/13 PASS
TF-020: real apply with -var="database_password=..." → <sensitive> redacted in real CLI output → graded 10/10 PASS
TF-021: real incompatible-version init genuinely failed ("no available releases match 3.0.0");
        real compatible apply → graded 7/7 PASS
TF-022: real apply (3 root resources) -> real moved-block refactor -> real plan
        ("Plan: 0 to add, 0 to change, 0 to destroy") -> saved+applied+exported ->
        graded 16/16 PASS
TF-023: real apply -> real hand-edit (drift) -> real plan (genuinely proposed
        a replace) -> real reconcile apply -> graded 5/5 PASS
TF-024: real `terraform test` -> "Success! 5 passed, 0 failed"; a deliberately
        wrong assertion -> "Failure! 3 passed, 2 failed" (negative control,
        genuine); static structure graded 6/6 PASS
```

Every container was removed after use (`docker rm -f`); no shared image
tag was touched; `docker ps -a` confirmed clean after each lab.

## 7. Full regression, after all changes

```
$ npx vitest run --root services/verifier
 Test Files  114 passed (114)
      Tests  2181 passed (2181)

$ npx vitest run --root services/lab-orchestrator
 Test Files  84 passed | 22 skipped (106)
      Tests  1567 passed | 296 skipped (1863)

$ npm run validate:labs
128 labs registered from 128 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings

$ npm run typecheck --workspace=services/verifier        → clean
$ npm run typecheck --workspace=services/lab-orchestrator → clean
```

**Before → after:** verifier 2138 → 2181 (**+43, 0 regressions** once the
two bugs above were found and fixed — both found *by* this task's own
testing, both fixed *within* this task, both reconfirmed clean).
Orchestrator unchanged at 1567/1567. Catalog 121 → **128 labs, 0 errors**
(17 + 7 new Terraform labs = 24; 121 + 7 = 128 total).

## 8. Full student-facing end-to-end — not performed, exact reason

Same reasoning as TF-EXPANSION-002/003's reports: this would require
standing up the api/orchestrator/terminal/progress services plus a
database, alongside this machine's other concurrent sessions that share
ports and containers. Not attempted. The live container tests in §6 are
the strongest evidence available without that stack — genuine sandbox
image, genuine Terraform CLI, genuine verifier code, for every one of the
seven implemented labs.
