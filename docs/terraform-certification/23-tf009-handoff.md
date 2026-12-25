# TF-CERTIFICATION-003A — TF-009 grading disclosure

**Owner — Claude Code, Terraform Labs. Priority — P1.** Reproduced in the certification checkout based on `95923164`. Check the current lab branch separately. This handoff makes no changes to lab content.

## Failing test

`apps/api/test/platform-sec-expected-values.test.ts:92–110`

`PLATFORM-SEC — expected values stay on the server > never restates a graded output value in a check label`

The assertion at line 110 reports that TF-009 puts the expected output value in a published check label.

## Cause and expected behavior

In `labs/terraform/tf-009-import-state/lab.yaml:238–242`, the `terraform_output_equals` requirement for `imported_port` repeats the exact value from line 241 in the label on line 242. The student projection in `apps/api/src/routes/labs.ts:80` publishes each label, falling back to the requirement type. Removing the private value field from the response therefore leaves the same answer visible in the checklist.

The test reads the real registry and compares each output label against its graded literal. It does not exercise the Certification Center. A student should see what is being verified without receiving the expected answer from the label.

## Reproduction

Run from the root of the Terraform Labs checkout with local dependencies installed. The isolated regression uses the shipped catalog and fake runtime fixtures.

```sh
node_modules/.bin/vitest run --root apps/api test/platform-sec-expected-values.test.ts --no-file-parallelism
```

## Recommended correction

Change the label to “The output matches the imported service port.” Check related labels in the same manifest, especially lines 185 and 212, for the same disclosure. Replace repeated answers with semantic descriptions where applicable. Keep the expected values, import checks, API projection and grading rules intact.

## Acceptance criteria

- The student checklist describes the imported port without repeating its graded literal.
- The unchanged isolated security suite passes all five tests. Run the full catalog loop again because an earlier failure can mask later labels.
- Correct imports still pass. An incorrect output and a hardcoded substitute still fail their original checks.
- Run `npm test -w @jumptotech/api -- --no-file-parallelism` and record the branch, revision, counts and remaining failures. Report evidence back to the certification owner for revalidation once the fix is available in that checkout.
- No exclusions, weaker assertions, infrastructure changes or deployments are required for this label correction.
