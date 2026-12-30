# CYB-001..060 — Faculty Content Acceptance Report (sanitized)

Branch: `cyber-release-002/clean`. This report records the owner's content-approval decision
for all 60 cybersecurity labs, made after the independent engineering review in
[34-final-engineering-review-60-labs.md](34-final-engineering-review-60-labs.md).

## Scope of this approval

**Educational content only.** This approval does not authorize production deployment, real
student access, merging this branch, or any AWS/infrastructure change. All of those remain on
hold pending separate, explicit decisions.

## Result

Recorded through the repository's existing supported review tool
(`scripts/cyber-lab-acceptance-review-cli.mjs`) — no ad hoc or out-of-band approval mechanism
was used, and no duplicate approval entries were created (one `review` call per lab, verified
by the tool's own non-duplicating index).

```
Total labs: 60
  Pending Review: 0
  Approved: 60
  Rejected: 0
ALL LABS APPROVED
```

Verified to survive a full restart of the faculty dashboard process (stopped and relaunched
against the same external, non-git state directory) — the result above was re-confirmed after
restart, not assumed.

## Content identity at approval time

Every approval is tied to a specific, verifiable revision of that lab's content: the `git`
tree hash of its `labs/cybersecurity/<slug>/` directory at commit `b288c414` (the same commit
that carries the final engineering review report). Before recording any approval, the working
tree was confirmed clean and identical to `origin/cyber-release-002/clean` — the content
approved is exactly the content that was engineering-reviewed and published, byte for byte.

The full lab-by-lab mapping (status, approval timestamp, content hash) is in
[35-faculty-acceptance-sanitized.csv](35-faculty-acceptance-sanitized.csv). The reviewer
identity and free-text review comments are intentionally omitted from this published version
— this file carries only what's needed to verify which content revision was approved and
when, not reviewer personal information.

## Instructor-review requirement — unaffected

This content approval does not change, bypass, or weaken the platform's own
`grading_mode: instructor_review` / `hybrid` gates. Confirmed unchanged on disk:
`CYB-005` and `CYB-060` remain `grading_mode: instructor_review`; every other lab keeps its
existing `automatic` or `hybrid` mode. A student's submission to any of these labs still
requires the same instructor sign-off it always did — this approval is about the lab's
*design*, not a waiver on grading any individual student's work.

## Local backup of the approval database

The authoritative, non-sanitized approval database (external to this git repository, as
designed — `scripts/cyber-lab-acceptance-review-cli.mjs` deliberately keeps review state out
of git) was copied to a second local path and verified byte-identical via checksum before this
report was written. See the operator-facing summary for the exact backup path and checksum —
not included in this file since it names a local filesystem path outside the repository.
