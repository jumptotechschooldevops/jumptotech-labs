# CYBER-EXPANSION-002 validation and release decision

**Ready for curriculum review.** Keep wave two uncommitted until review.
The local first-wave checkpoint is `69bf1f95`. It contains 64 changes,
including the 60 handoff paths, two grading implementation files, the
regression suite and [the audit](13-live-audit.md).

## Evidence by lab

| IDs | Testing performed |
|---|---|
| 003, 006, 013, 016 | Local API start, student WebSocket authentication, reading evidence, wrong and incomplete reports, correct grade, session end and fresh progress read |
| 001–002, 004–005, 007–012, 014–015, 017–020 | Same stack, scripted baseline and correct solution through the student terminal |
| 012 and 020 | Reversed policy rejected on the real stack. CYB-012 also has nine positive and negative verifier scenarios |
| 021–040 | Same stack. Blank submission failed. Selecting the required lines with sed passed the evidence check alone. Adding the correct report passed the lab. Ended each session |
| 021–040 | Additional fixture tests use separate row indices and answers against the seeded records. They reject empty or excessive evidence, reversed multi-row selections, duplicate answers and every incorrect or missing field |

All 40 labs had live local sessions. No lab was tested solely with fixtures.
After restarting the API the progress endpoint reported 40 completed CYB
records. The dedicated Compose project and its volume were removed. The
tests used local cached images, mounted API and service code, synthetic
records and network-disabled Linux sandboxes. Student interaction used
HTTP and WebSocket protocols directly. Browsers, SSO in the student flow,
deployment, production identity and external infrastructure were outside
this validation.

## Reproduction

1. Run `npm run validate:labs` and `npm run typecheck` in the checkout.
2. From services/verifier run `../../node_modules/.bin/vitest run test/cybersecurity.test.ts --maxWorkers=1`. The full suites use the same command without the test filename from each workspace.
3. For local acceptance, isolate the Compose project, database, runtime owner, ports and sandbox network. Start one session at a time. Check the unchanged state, then submit just the selection and finally both files. Use the fixture row numbers as a reviewer key. End the session and read progress again after API restart.

## Limits and review gates

The Windows, Active Directory, IAM and SIEM cases are Linux text
simulations. KQL is interpreted by hand. A passing grade establishes the
submitted extract and named values. It cannot establish the student's
reasoning, enforce the suggested interview timebox, evaluate a spoken
answer or show that a live directory or firewall was changed.

Review the [grading caveats](13-live-audit.md), particularly SSH directive
matching and manual password-lock confirmation. Check the browser layout,
keyboard access and clarity of the synthetic cases with a pilot group
before wider rollout. Certification tags describe practice topics only.

## Regression results

The catalog registered 157 definitions with both paths, zero errors and
zero warnings. Workspace typechecking and Bash syntax checks for all 40
seeds passed. Vitest ran with one worker per suite.

| Workspace | Passed | Skipped |
|---|---:|---:|
| Verifier | 2,067 | 0 |
| Lab orchestrator | 1,567 | 296 |
| API excluding authentication file | 1,017 | 139 |
| API authentication on alternate loopback port | 16 | 0 |
| Progress | 131 | 2 |
| Web | 339 | 0 |
| Total | 5,137 | 437 |

Port 45931 was occupied. Two issuer tests timed out on that port. A
temporary copy of the authentication suite changing only the port to
24816 passed and was removed. An intermediate API rerun also failed one
session ownership metrics test during session creation. The complete
final API run excluding the separately tested authentication file passed,
including the metrics test. The reason for the transient failure remains
unknown. The 29 cybersecurity tests passed again with the reversed
selection assertions included. Repeat runs are counted once.
