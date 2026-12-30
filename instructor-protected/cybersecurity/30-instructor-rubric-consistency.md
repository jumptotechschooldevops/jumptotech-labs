# Instructor rubric and assessment consistency

**Curriculum pass CYBER-CURRICULUM-003.** Addresses the "independent
scorer agreement pending" gap noted in both the prior independent audit
(section 06, P1/06) and `docs/cyber-grading/README.md`
("Independent scorer agreement pending under T"). Does not change any
grading code — this is a decision procedure for the human reviewing a
submission in Assignment Management, on top of the existing automated
checks and the per-lab prompts already in
[20-instructor-guide.md](20-instructor-guide.md).

## The problem this addresses

Two instructors reviewing the same submission can reach different
decisions for the same reason every rubric-free review process can: one
treats "the automated checks passed" as sufficient, the other probes
harder on the oral question and finds the student cannot defend the
answer. Neither is wrong by the letter of the lab's own task text
("Technical pass only. For instructor credit submit a separate note...");
the instructions name *what* must be submitted but not *how good* that
submission must be to earn approval. This document adds the missing
"how good."

## A four-band decision rule, for every Hybrid or Instructor-mode lab

Apply this band **after** the automated checks have already passed (a
submission that fails the automated checks is never reviewed against this
rubric — fix the technical work first).

| Band | Criteria | Action in Assignment Management |
|---|---|---|
| **Strong pass** | Submission note names the specific record IDs/timestamps the lab's task asks for, states one plausible alternative explanation, and the student answers the lab's oral debrief question (from [20-instructor-guide.md](20-instructor-guide.md)) correctly and promptly, in their own words. | Approve |
| **Pass** | Submission note is present and technically correct, but thin — it restates the worksheet answer rather than adding reasoning, or the oral answer needed one follow-up prompt to land. | Approve, but note the thinness in your private tracking (see the end-of-pilot sign-off in `CYBER-INSTRUCTOR-ACCEPTANCE-CHECKLIST.md`) so a pattern across many students is visible later |
| **Needs revision** | Submission note is missing a required element (confidence, authorized next action, or owner) or the student cannot answer the oral question at all on the first attempt. | Revision, with the specific missing element named in your feedback — never approve "on the promise" that they'll add it later |
| **Fail / redo** | The written note contradicts the technical evidence (e.g., claims a source IP the log does not support), or the student's oral answer reveals they do not understand why the automated check passed. | Revision; if it recurs on the same student across two labs, flag for a short one-on-one, not just another revision request |

This band answers the open question from the prior audit's P1/06 finding
directly: **a strong pass and a pass both result in Approve in the
platform**, which is intentional — Assignment Management has no
"approve with reservations" state, and inventing one outside the tool
would create exactly the kind of untracked side-channel this whole
curriculum pass is trying to close. The distinction between them is for
the instructor's own calibration record, not for the student's grade.

## Calibration exercise (run once, before the first graded cohort)

1. Pick three already-completed submissions for the same lab (use
   synthetic/test accounts, never real student data for this exercise if
   none exist yet — see
   [31-beginner-pilot-curriculum.md](../../docs/cybersecurity-expansion/31-beginner-pilot-curriculum.md) for
   where to get them).
2. Two instructors independently score all three against the band table
   above, without discussing first.
3. Compare. Disagreement on which band a *specific* submission falls into
   is the signal to discuss — not disagreement on the band *definitions*,
   which should already be settled by reading this document.
4. Repeat for CYB-005 specifically (the password-lock witness step) and
   CYB-020-class judgment calls (priority between two plausible incidents)
   — these are the two places the prior audit found the most
   attribution/priority ambiguity (P1/05, P1/06).

## Where this still falls short

- This rubric reduces disagreement; it does not eliminate it. Two
  instructors can still read the same thin note differently.
- It assumes the instructor has actually read
  [20-instructor-guide.md](20-instructor-guide.md)'s per-lab prompt before
  reviewing — nothing in the platform enforces that. Put the relevant row
  open on a second screen during review.
- It does not address CYB-056–060's `INSTRUCTOR_REVIEW_REQUIRED` labs,
  which have no automated score at all — those need the
  [shift rubric](21-shift-rubric.md) and are explicitly a separate,
  heavier review, not covered by the four-band table above.
