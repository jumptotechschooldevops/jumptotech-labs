# Verification Coverage and Limitations — First 20 Labs

> Historical snapshot. See the [updated live audit](13-live-audit.md) for corrections and current grading.

**Record.** 2026-12-24. Every requirement type the 20 Cybersecurity labs use,
and the documented limits of what automated grading can actually prove for
each lab. See [docs/verifier-requirement-vocabulary.md](../verifier-requirement-vocabulary.md)
for the platform-wide vocabulary this reuses unchanged.

## Requirement types used (no new verifier code)

| Type | Labs using it | What it actually proves |
|---|---|---|
| `file_exists` | all 20 (setup baseline checks) | A seeded or student-created file exists |
| `directory_exists` | CYB-004 | A directory exists |
| `file_mode` | CYB-001, CYB-004 | A file's permission bits, exactly as `stat` reports them |
| `file_contains` | CYB-007, CYB-009, CYB-010, CYB-012, CYB-014, CYB-018, CYB-020 | Named substrings are present and/or absent in a file — **membership, not order or structure** |
| `file_key_value` | CYB-001–006, CYB-011, CYB-013–020 | One worksheet key holds exactly the stated value, answered once |
| `path_absent` | CYB-010, CYB-018, CYB-020 | A path no longer exists |
| `process_running` / `process_not_running` | CYB-008, CYB-020 | A process matching a command-line pattern is or is not currently running |
| `user_exists` | CYB-005 | An account exists in `/etc/passwd` |

## What automated grading cannot verify (documented limitations)

1. **Order, in `file_contains` checks (CYB-012).** The firewall-policy lab
   teaches first-match-wins rule evaluation, but `file_contains` is a
   substring-membership check with no concept of line order. A student who
   lists the four correct lines in the *wrong* order (e.g., `DENY all all`
   before the three allows) currently still passes. The task and hints teach
   the correct concept regardless; the grade is weaker than the lesson. See
   [08-60-labs-roadmap.md](08-60-labs-roadmap.md) group B for the requirement
   type that would close this gap.

2. **"Found it yourself" vs. "looked at the answer key," for worksheet-style
   labs.** Every `file_key_value` check can be satisfied by a student who
   guesses, copies a classmate's answer, or is told the value out of band.
   This is a known, accepted limitation of any text-answer grading model —
   the same one `LINUX-007`'s existing worksheet checks accept. It is
   mitigated, not eliminated, by pairing most worksheets with a hands-on
   action the worksheet alone cannot fake (CYB-001's three `chmod`
   corrections, CYB-005's account lock, CYB-008/CYB-020's process
   termination, CYB-018's file move).

3. **A worksheet value can be correct for the wrong reason.** `FAILED_ATTEMPTS=9`
   on CYB-003 is graded as a bare string match; a student who miscounts to 9
   by luck passes the same as one who counted correctly. No requirement type
   on this platform currently grades *process*, only *outcome* — this is
   true of every text-answer lab on the platform, not specific to
   Cybersecurity.

4. **CYB-009's `visudo -c` instruction is unverified.** The task tells the
   student to validate their sudoers edit with `visudo -c -f
   /etc/sudoers.d/webapp` before considering the task done, but no
   requirement checks that the student actually ran it — only that the
   resulting file content is correct. A malformed-but-matching file (for
   example, extra trailing content that still contains the required
   substring) would still pass `file_contains`. This mirrors the acknowledged
   limitation of (1).

5. **Baseline "proves the plant" checks are a different kind of
   `setup.verify` entry than the final `requirements`.** Several labs
   (CYB-001, CYB-004, CYB-005, CYB-007, CYB-009, CYB-012, CYB-020) assert a
   baseline insecure state in `setup.verify` to document the seed script is
   working as intended during development and CI; these are not shown to
   the student as pass/fail criteria for *their* work, only the
   `requirements:` block is. This mirrors the existing
   `LINUX-003`/`LINUX-007` pattern exactly.

## Label-disclosure check

`services/lab-orchestrator/test/catalog-label-disclosure.test.ts` ("never
name the answer a check grades") caught a real leak during this task:
CYB-001's `file_mode` requirement labels originally named the exact
filenames (`release-notes.txt`, `backup.sh`, `app.env`) that were also the
correct answers to the same lab's `file_key_value` worksheet checks — handing
the worksheet answer to any student who read the check list before
attempting the task. Fixed by rewording the three labels to describe the
property being checked ("The world-writable file's permission is
corrected") rather than naming the file. Re-run clean afterward; see
[10-test-results.md](10-test-results.md).

## Summary

- **20/20 labs** use only pre-existing requirement types — zero new verifier
  code shipped in this pass.
- **1 documented, accepted grading gap** (CYB-012 order-checking) and **1
  real issue found and fixed** (CYB-001 label disclosure) during this task's
  own test run, not found later.
- Every limitation above is a property of the *text-answer grading model*
  that predates this task (shared with `LINUX-007` and others), not
  something unique to the Cybersecurity track.
