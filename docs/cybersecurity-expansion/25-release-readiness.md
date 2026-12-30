# Release readiness and technical limitations

**Internal review candidate. Hold independent assessment and wider rollout.**
Use the [remediation report](27-remediation-results.md) for current test
results. Reports 01–17 and 24 describe earlier states. The only local
checkpoint for the first 40 predates these fixes. Review and version the
candidate before consuming the [inventory](assignment-inventory.json).

## What completion means

The platform records technical progress. Assignment integration must read
grading_classification, automatic_final_credit and instructor_review_required
together. Keep reviewed competency pending in the external course record
until a qualified reviewer applies the rubric. No new review workflow,
artifact store or grade synchronization is implemented. Save reports before
ending a sandbox. Treat the instructor key and replay scripts as restricted
course materials. Anyone with checkout access can see fixed answer keys.

The stored evidence exercises use fictional data in Linux containers.
Windows, AD, identity, SIEM, endpoint and cloud activity is simulated.
The query workshop runs locally on built-in data. It cannot establish native
KQL, product operation, cloud configuration or job readiness. Estimated
minutes cover exercises, with separate debrief time except where specified.

## Boundaries of the technical checks

- CYB-001/004 check final object type, owner, group, mode and contents. Synthetic student ownership permits unprivileged reads after chmod. A byte-identical replacement is indistinguishable from the original. No ACL or filesystem history is asserted.
- CYB-005 requires a witnessed password lock. Shell status alone does not close other access paths. CYB-007 checks the four required global settings in a closed grammar. Unrelated optional lines are constrained when present. No effective daemon, Match, Include, reload or live access test is claimed.
- CYB-009 validates a narrow staged grammar. Confirm syntax separately with visudo. CYB-012/020 use staged text and synthetic outcomes. No packet forwarding or real containment occurs.
- CYB-008/010/018/020 require seed observations and final state. A failed seed must be investigated as setup failure. A root-capable sandbox can alter local observations. Spontaneous process exit and a student action can leave the same state. Require witnessed action for attribution.
- Record comparisons preserve source text for the guarded files. These controls do not cover every supporting note in early labs. No physical chain of custody is implied.
- The second fixtures are fixed practice. Narrative length, extracted rows and filled fields cannot establish independent reasoning. Require a changed, unreleased case and a separate defense.

## Before wider use

1. Have independent reviewers repeat the cases on the candidate, compare severity decisions and examine the closed grammars and evidence limits.
2. Run the unaided novice pilot and changed-data defense in the teaching guide. Recalibrate durations, hints and the interview assessment using observed results.
3. Confirm a restricted channel for student notes and an owner for manual scores. Test that downstream completion cannot silently grant professional credit.
4. Monitor the historical intermittent API setup failure with the response assertion in place. The original failing response is unavailable. A successful rerun does not identify its cause.
