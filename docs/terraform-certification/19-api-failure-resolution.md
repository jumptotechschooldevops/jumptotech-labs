# TF-CERTIFICATION-003 — API failures and Claude handoff

Observed on feat/terraform-certification-center at 95923164 with local changes. Previous evidence comes from the full TF-CERTIFICATION-002 run and its retained failure log. [Current totals](18-certification-qa.md) are separate.

## Reliability simulation

`apps/api/test/five-student-reliability-simulation.test.ts`
`five students, and a sixth, through every lifecycle operation at once > keeps every invariant (seed 7)`

The old log records a TypeError on line 324 reading tracks from undefined during the final GET /api/me/progress. The test read body.data.tracks before checking status or the envelope. The old trace omitted the response status, so the cause of that particular missing data object is unresolved. There is no evidence identifying a specific server error or rate limit.

Six simulated students share a fake container runtime and in-memory progress service. The seed fixes action choices. Concurrent scheduling varies across runs. The harness does not mount the certification dependency. The isolated seed passed 12 of 12 fresh Vitest invocations. All three seeds passed ten further invocations, 30 executions in all. Those counts overlap neither the two full suite modes nor the earlier TF-CERTIFICATION-002 run. The historical failure is intermittent and was not reproducible in the targeted sample. A deterministic failure of seed 7 was not observed.

Added HTTP 200 and array assertions before the dereference, including the synthetic student and error code in failure diagnostics. Retained the exact attempt-count, ownership, status and cleanup checks. No automatic retry or relaxed assertion was added. If this fails again, capture the route status and error code, then correlate with the in-memory request lifecycle. Do not log credentials or response bodies.

## Handoff for Claude Code · TF-009

**Priority P1. Owner Claude Code, Terraform lab content.** The failing invariant is `PLATFORM-SEC — expected values stay on the server > never restates a graded output value in a check label` in `apps/api/test/platform-sec-expected-values.test.ts:110`. The isolated file produced four passes and one failure.

At this checkout, inspect `labs/terraform/tf-009-import-state/lab.yaml:238–242`. The `terraform_output_equals` requirement for `imported_port` repeats its literal value from line 241 in the public label on line 242. The test iterates the shipped catalog directly. No Certification Center response generates this label. Inspect the adjacent adoption and file-content labels at lines 185 and 212 for the same disclosure.

Replace the public label with “The output matches the imported service port.” Use semantic descriptions for other labels disclosing the same result. Preserve all verifier values, import checks and negative cases. Confirm the public checklist omits the graded literal and that incorrect output is still rejected. Run the following in the lab owner's own checkout and report the revision and results.

```sh
node_modules/.bin/vitest run --root apps/api test/platform-sec-expected-values.test.ts --no-file-parallelism
npm test -w @jumptotech/api -- --no-file-parallelism
```

Acceptance requires the original unchanged security assertion to pass and the full catalog loop to reach every subsequent check. A first failure can conceal later occurrences. No lab files were edited in this task. The finding applies to this certification worktree. Verify the current lab branch independently.
