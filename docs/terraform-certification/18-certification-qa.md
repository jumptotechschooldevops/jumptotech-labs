# TF-CERTIFICATION-003 — Certification QA

Local verification on 2026-12-24, branch feat/terraform-certification-center at 95923164 plus uncommitted work. The base commit identifies the checkout. The tests exercised working changes.

## Current final results

| Suite | Passed | Failed | Skipped | Total |
|---|---:|---:|---:|---:|
| API with disposable PostgreSQL | 1117 | 1 | 119 | 1237 |
| Web | 341 | 0 | 0 | 341 |
| Progress with disposable PostgreSQL | 155 | 0 | 3 | 158 |
| API comparison without database opt-in | 1075 | 1 | 122 | 1198 |
| Certification API subset with PostgreSQL | 44 | 0 | 0 | 44 |

The final two rows overlap the first. Do not add them. The certification subset consists of 27 course tests, 16 release tests and one concurrent expiration integration test. No new retries were configured. The diagnostic sampling for seed 7 is described in [API failure resolution](19-api-failure-resolution.md). Both API modes returned exit code 1 for the unchanged lab catalog assertion. The first database-enabled development run preceded three additional loader checks and one expiry test. It had 1,113 passes, one failure and 119 skips.

The control center can ingest [structured test results](certification-test-results.json). The primary runs contain the three disjoint suites. The comparison and focused checks are separate fields. Historical data has an explicit historical flag. Totals include skipped tests. A known historical flake is not a new failing test.

## Historical baseline

TF-CERTIFICATION-002 recorded 1,058 passes, 121 skips and two API failures. The API comparison now includes 16 new always-on release tests, a gated database check, and a passing reliability seed. Enabling database suites changes the number of registered tests. Database comparison and current production readiness are different questions.

## Other checks

- Workspace TypeScript, workspace build and diff whitespace checks passed.
- Offline content validation with Terraform formatting passed, including 33 configuration fragments, 35 mapped lab IDs, 103 active reference records and documentation links. This used the saved reference inventory and did not fetch external URLs. The editorial status still contains two failed-reference entries.
- [Browser workflows](20-browser-workflow-validation.md) passed with synthetic accounts on the existing local preview.
- [Exam integrity](21-exam-integrity-review.md) records the score, expiry, bundle and isolation evidence.
- [Release readiness](22-certification-release-readiness.md) remains blocked. No educational approval or production access was granted.

## Reproduction

Run serially with workspace dependencies installed. The following API command uses the default environment. To exercise persistence suites, explicitly set RUN_DB_TESTS=1 and point TEST_DATABASE_URL at a separate disposable local PostgreSQL database for each workspace. Those tests can truncate test data. Never target the running preview database. QA used separate empty databases on loopback port 45943 and stopped that temporary cluster afterward.

```sh
npm test -w @jumptotech/api -- --no-file-parallelism
npm test -w @jumptotech/web -- --no-file-parallelism
npm test -w @jumptotech/progress -- --no-file-parallelism
npm run typecheck
npm run build
node scripts/terraform-certification/check-bundle.mjs
python3 -B scripts/terraform-certification/validate.py --hcl
git diff --check
```

No sandbox provider, AWS environment or production service was used. No grading logic, laboratory implementation, other worktree or Control Center source was changed.

## TF-CERTIFICATION-003A local checkpoint

The original tables above describe TF-CERTIFICATION-003. At checkpoint, all 44 certification API tests and all 341 frontend tests passed. Progress had 155 passes and three skips. Workspace type checking, build, content validation, bundle screening and staged whitespace checks passed.

The first browser run read a recommendation link shared by the outgoing results page and the incoming dashboard. It compared two different objective codes. The walkthrough now targets the recommended next steps panel and waits for the actual URL before checking the exact selected objective. Two successive runs passed using the live preview and disposable accounts. The original API process remains running, so the new release loader was exercised in the automated API tests. The walkthrough adds synthetic attempt history.

The first database-enabled API run had 1,116 passes, two failures and 119 skips. Alongside [TF-009](23-tf009-handoff.md), the in-process billing fixture failed once at `apps/api/test/billing-webhooks.test.ts:284` in “the plan comes from the offer the provider charged for”. The response lacked the expected error object. The fixture does not mount the certification router. All 29 billing tests passed on each of three isolated reruns. The cause remains unresolved. Retain the original assertion and investigate response status and shape if it recurs. No payment provider or billing implementation was changed.

The complete API rerun with a fresh disposable database recorded 1,117 passes, one failure and 119 skips. Only the unchanged TF-009 label assertion failed. This checkpoint preserves the blocked release status.
