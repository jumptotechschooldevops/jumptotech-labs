# 47 — Production Readiness (TF-EXPANSION-007)

## Recommendation: GO, conditional on committing this task's work and on the two disclosed, pre-existing limitations below

This is a recommendation to merge and ship the 50-lab Terraform
curriculum as it stands at the end of TF-EXPANSION-007 — not a claim
that every objective, interview level, or certification domain is fully
covered (see `46-interview-readiness.md` for the honest, itemized
version of that question).

## What is confirmed, with evidence, as of this task

- **50 Terraform labs, 154 total platform labs**, 0 catalog validation
  errors (`44-complete-50-labs-matrix.md`).
- **Zero regressions** in the existing 45 Terraform labs or any other
  track: verifier 2323/2323, orchestrator 1569/1569 (296 skipped, same
  counts as the pre-task baseline), typecheck clean across every
  workspace (`45-final-regression-report.md` §§1–4).
- **All five new labs live-tested end to end** through a real isolated
  stack, real sandbox containers, real hand-typed fixes, real progress
  persistence, real cleanup — not fixture-only (`45-final-regression-report.md`
  §6).
- **One real grading-integrity defect found and fixed** during that live
  testing (TF-047's drift check), caught specifically *because* live
  testing was done, not skipped in favor of fixture tests alone
  (`45-final-regression-report.md` §7, `43-final-five-labs.md`).
- **TF-042 and TF-045's synthetic state fixtures are genuinely tracked by
  git**, confirmed directly (`git ls-files`) per this task's own Phase 1
  verification — and the same `.gitignore`-exclusion trap recurred for
  TF-047's seed state file in this task, caught and fixed with `git add
  -f` before anything was staged for commit.
- **TF-009 rechecked, no regression found**, a second time, independently
  of the first investigation in TF-EXPANSION-006A
  (`45-final-regression-report.md` §8).
- **No secrets, real credentials, AWS access, or unintended file
  changes** — `git status --short` after all work shows exactly the 13
  intended paths (10 new lab directories' worth of files plus 3 modified
  shared files), reviewed individually.
- **No other running project was disturbed** —
  `jumptotech-career-ai` and `career-ai-beta-test` confirmed unaffected
  before, during, and after every stack brought up in this task.
- **Nothing committed, pushed, merged, or deployed**, per this task's
  explicit instruction — the working tree is left exactly as `git
  status` reports it, ready for review and a future commit, not
  pre-empted by one.

## What is disclosed, not hidden, as a limitation rather than a blocker

- **TF-014 remains deployment-blocked** on the shared `:latest` image —
  unchanged, confirmed again directly in this task
  (`45-final-regression-report.md` §9). Its content is correct; only its
  deployment is blocked, and only on this one image tag. This is not a
  regression introduced by this task and is explicitly out of this
  task's scope to fix (no shared image tag was modified, per
  instruction).
- **TF-045 and TF-050 are both classified Partial-automatic**, for a
  named, specific, and identical reason: their written deliverables are
  graded for structure and required facts, never for reasoning quality.
  This is stated in three separate places across this task's
  documentation so it cannot be lost in a future edit
  (`44-complete-50-labs-matrix.md`, `45-final-regression-report.md` §10,
  `46-interview-readiness.md` §4).
- **TF-046–050 are not yet remapped against HashiCorp's 37-objective
  certification matrix** — an open item named in
  `46-interview-readiness.md` §1 and §7, not silently dropped.

## Why "GO, conditional" rather than an unconditional GO

The work is complete, tested, and internally consistent, but it has not
yet been committed — this task was explicitly instructed not to commit.
"GO" here means: a reviewer can commit this work as-is with confidence
that it was genuinely tested (not merely written), that it caused no
regression, and that every limitation it carries is already named in
writing. It is not a claim that the curriculum has reached its final
form — §7 of `46-interview-readiness.md` names concrete next steps
(the 37-objective remap, a possible dedicated comprehensive final exam,
the TF-014 image rebuild) that remain open, deliberately, for a future
task.
