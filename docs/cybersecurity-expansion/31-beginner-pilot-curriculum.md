# Structured beginner pilot curriculum

**Curriculum pass CYBER-CURRICULUM-003.** A session-by-session plan for a
first cohort of true beginners, scoped to the ten labs this pass just
improved for accessibility (CYB-001–010, excluding CYB-007's content,
which was left untouched to preserve its automatic-grading hash — see
"Why CYB-007 is unedited" below). Does not grant educational approval;
see [25-release-readiness.md](25-release-readiness.md) for that decision.

## Why this scope, not the full 60

- CYB-001–010 are the only labs in the catalog that have now been through
  two full passes: the original independent audit (CYB-INDEPENDENT-AUDIT-001),
  a grading-integrity remediation (CYBER-EXPANSION-004 /
  CYBER-GRADING-001A), and this pass's accessibility pass (worked
  examples, prerequisite rationale, orientation to the worksheet format).
- Difficulty in the full catalog is 6 beginner / 34 intermediate / 20
  advanced labs; CYB-001–010 is where the beginner-to-intermediate ramp is
  gentlest and best understood.
- Modules 5–12 (CYB-021–060) gained corrected, topic-specific references in
  this same pass (Windows, Active Directory, KQL, SIEM and AWS sources
  alongside the generic one each already had) but have not had a second
  pedagogical read the way 001–010 just did, so they are not yet
  recommended for a true-beginner pilot.

## Why CYB-007 is unedited

`apps/api/src/assignmentEvidence.ts` pins CYB-007's (and CYB-012's) exact
content against a SHA-256 hash recorded at a specific commit; only while
that hash matches does Assignment Management treat the lab as eligible
for `FULLY_AUTOMATED` credit. Editing CYB-007's story or hints for this
pilot — even just prose — would silently and permanently disable its
automatic grading path until someone re-reviews and re-pins the new
content, which is an application-code change this task explicitly
excludes ("do not change grading engine or application code"). CYB-007
remains in the pilot exactly as it already was; instructors should simply
be aware it was not touched in this pass.

## Session plan

| Session | Labs | Est. time (25% buffer) | Focus |
|---|---|---|---|
| 1 | CYB-001 | ~30 min | Worksheet format orientation (new story text explains the `KEY=value` convention once, for the whole track); permission risk identification |
| 2 | CYB-002 | ~25 min | CIA triad, using the new worked example (a lost-USB-drive scenario, not one of the graded incidents) before the graded cases |
| 3 | CYB-003 | ~40 min | Out-of-order timestamps — the new hint walks through sorting a *different* log before the student sorts the real one |
| 4 | CYB-004 | ~30 min | Searching a tree instead of named files; the new hint explains the octal permission digit with a neutral example |
| 5 | CYB-005 | ~40 min | **Instructor must personally run `sudo passwd -S sync-agent`** — the platform's own check does not verify the password lock; the new hint explains why ordinary system accounts (`bin`, `daemon`, `www-data`) are not findings |
| 6 | CYB-006 | ~45 min | Spraying vs. brute force — new story explicitly contrasts it with CYB-003 |
| 7 | CYB-007 | ~40 min | Unedited; use [20-instructor-guide.md](20-instructor-guide.md)'s existing CYB-007 row for the debrief |
| 8 | CYB-008 | ~35 min | Observe-before-you-kill; new hint gives a "what's normal" worked example first |
| 9 | CYB-009 | ~40 min | Sudoers syntax; new hint explains the `user ALL=(runas) NOPASSWD: command` shape generically, without stating the actual Runas value this lab requires |
| 10 | CYB-010 | ~55 min | Capstone — new story explicitly names which of the three earlier labs (006, 008, 009) each sub-task draws on |

Total: ~6 hours 40 minutes core instruction, across 10 sessions. Plan one
session per class meeting rather than compressing — several of these labs
(005, 010) explicitly need instructor presence for the non-automated
verification step, which does not work in a self-paced, unsupervised
format yet.

## Before session 1

1. Run the calibration exercise in
   [30-instructor-rubric-consistency.md](30-instructor-rubric-consistency.md)
   with another instructor, using any already-completed test submissions
   you have — never real student data if none exist yet.
2. Tell students explicitly, out loud, where the "preserve your note
   outside the sandbox" instruction means: the Assignments page's
   "Submission notes" field. The lab text itself does not name this
   destination — a known gap raised in the independent review that
   preceded this curriculum pass — so say it directly rather than relying
   on the lab to say it.
3. Confirm no student account can browse this repository. See
   [32-restricted-access-inventory.md](32-restricted-access-inventory.md)
   for exactly which files that matters for.

## What "done" means for this pilot

Completing all ten sessions demonstrates the specific, narrow skills each
lab's objectives state — it is not a certification, not a job-readiness
assessment, and not independent educational approval. See
[25-release-readiness.md](25-release-readiness.md) for the standing
position on that distinction, which this pass does not change.
