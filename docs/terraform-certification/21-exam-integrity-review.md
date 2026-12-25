# TF-CERTIFICATION-003 — Exam integrity review

## Server decisions

All five forms were graded against full and partial responses. For each form 0 and 47 correct fail, while 48 and 60 pass. The 80 percent threshold is internal to JumpToTech. Blank and partial answers receive zero. Reversing multi-select order preserves the exact-set score. The content validator additionally exercises 305 totals, 736 subsets and all 300 shuffled keys.

The existing browser preview returned 60 active items with only id, type, question and options. No feedback, result or explanation was supplied for the active exam. An early review received 409. Adding a client deadline to a save received 400. After refresh the saved values, attempt ID, deadline and flag remained intact. Submission locked the result. A repeated submission returned 409 without incrementing revision. The same result reopened from history and per-item feedback appeared after completion.

The second identity could neither see the first identity's attempt in state nor save, review or finalize it. Foreign commands returned 404. Concurrent starts produced one success and one conflict. A duplicate option index returned 400 with no saved changes. The anonymous request returned 401 and an unauthorized local identity received 403.

## Expiry

Server start and deadline differ by 3,600,000 ms. The UI derives displayed time from server time. Tests exercise one millisecond before expiry, the exact boundary and delayed access. The new database integration test uses a synthetic past deadline and two competing sweeps. Only one revision was added. The saved flag and answers persisted, the recorded end was capped at the deadline, later writes were rejected and an additional sweep left state unchanged. No real account clock was changed.

## Bundle checks

Run the workspace build followed by `node scripts/terraform-certification/check-bundle.mjs`. The scanner checks Vite assets including maps for private paths, question and check identifiers, prompts, explanations, complete check records, interview material, literal answer fields and correct-index arrays. All 22 assets passed the structured checks. Four private file markers, 1,554 bank strings, 600 interview strings and 625 check markers had zero hits.

The initial raw substring scan matched 70 short check answers, all at most 12 characters. The same strings occurred in ordinary application text, CSS and dependencies. Standalone overlaps are reported separately. Every check is still tested by ID, prompt and complete record. Literal answer fields are checked regardless of length. This is static regression evidence, not a proof against every possible encoding. The local Vite test also denied direct requests for four private source files.

The practice bank and exams share material by design. Prior practice can teach a student the same answer. These controls support practice assessments and do not establish proctored exam security.
