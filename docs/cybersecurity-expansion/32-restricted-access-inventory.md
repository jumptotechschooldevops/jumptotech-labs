# Instructor-only material requiring restricted access

**Curriculum pass CYBER-CURRICULUM-003.** An inventory, not a fix. This
repository has no per-file access control — anyone with `git checkout`
access to it can read every file listed below. The platform's own RBAC
(`docs/assignment-management/06-authorization-and-isolation.md`) governs
who can do what *inside the running application*; it says nothing about
who can read these files *in the repository*, which is a separate
exposure the application's access control cannot close.

## Files that must never reach a student account

| Path | Why it is instructor-only |
|---|---|
| `docs/cybersecurity-expansion/20-instructor-guide.md` | Names the exact debrief question and the expected defensible answer for every lab |
| `docs/cybersecurity-expansion/21-shift-rubric.md` | Scoring rubric for the CYB-060 capstone, including what a passing answer must contain |
| `docs/cybersecurity-expansion/22-interview-readiness.md` | Interview-style answer keys |
| `docs/cybersecurity-expansion/26-instructor-debrief.md` | Per-lab debrief prompts and expected answers across the full catalog |
| `docs/cybersecurity-expansion/30-instructor-rubric-consistency.md` (this pass) | States the pass/revision/fail bands and the specific judgment calls instructors are told to probe |
| `docs/cybersecurity-expansion/audit/decisions.csv` | A row-by-row ledger of every synthetic scenario and its pass/fail verdict — functionally an answer key for the verifier's test fixtures |
| `docs/cybersecurity-expansion/audit/replay.test.ts.txt` | Generates passing values from each lab's own `requirements` — reading it hands over the logic that derives a correct answer for any of the 60 labs |
| `docs/cybersecurity-expansion/audit/browser.cjs.txt` | Drives a real browser session through known-answer submissions against a live stack; same exposure as the file above |
| `docs/assignment-management/18-grading-integrity.md` | Documents exactly which checks are weak and how (useful to an instructor hardening a rubric, equally useful to a student looking for the easiest path to a false pass) |

## Files that are lower-sensitivity but still shouldn't be casually shared

| Path | Why |
|---|---|
| `docs/cyber-grading/matrix.md`, `docs/cyber-grading/coverage.csv` | List exactly how many checks exist per lab and which are automatic vs. instructor-reviewed — tells a motivated student which labs have the weakest automated coverage |
| `docs/cybersecurity-expansion/assignment-inventory.json` | Machine-readable version of the same grading-method metadata |

## What is already safe to share with students

Everything under `labs/cybersecurity/*/lab.yaml` and `setup/seed.sh` is
meant to be read by the student running that lab — these are not
restricted. The `references:` list in each lab (including the sources
added in this pass) is explicitly for students.

## Recommended control (not implemented — this is documentation, not a code or infrastructure change)

1. **If students ever receive repository checkout access** (for local
   development, contributing, or running the stack themselves), the
   instructor-only paths above must be excluded — for example, by giving
   students a filtered export of `labs/` and selected `docs/` only, never
   a clone of the full repository.
2. **If this repository is hosted anywhere with org-wide visibility**
   (an internal GitHub org a bootcamp's students can also see, for
   instance), confirm visibility is scoped to staff before any pilot
   begins — a naming convention (`.txt` instead of `.test.ts`, as the
   `audit/` folder already uses) is not an access control and does not
   survive a student being added to the same org/team.
3. **Do not paste contents of any instructor-only file into a
   student-facing channel** (chat, shared doc, ticket) even partially —
   several of the debrief answers are short enough that a partial paste
   still gives away the specific fact being tested.

## Verification performed for this pass

Confirmed, by reading `apps/web/src/pages/*` and `apps/api/src/*`, that
none of the files in the first table are served through any application
route — the exposure is confined to direct repository access, not a web
endpoint. No code was changed to produce this finding or this list.

## Remediation performed — JTT-CYBERSECURITY-INSTRUCTOR-PROTECTION-002

Isolated local worktree only; not pushed, merged, or applied to production.

Ten of the files above — `02-instructor-guide.md`, `20-instructor-guide.md`,
`21-shift-rubric.md`, `22-interview-readiness.md`, `26-instructor-debrief.md`,
`30-instructor-rubric-consistency.md`, `audit/decisions.csv`,
`audit/replay.test.ts.txt`, `audit/browser.cjs.txt`, and
`docs/assignment-management/18-grading-integrity.md` — were moved out of
this repository's public tree into `instructor-protected/` (same worktree,
excluded from `docs/README.md`'s documentation contract and from the
Docker build context). Each original path now holds a short tombstone
instead of the real content; nothing was permanently deleted, and prior
git history on this branch was not rewritten.

**Not relocated, by design:** `assignment-inventory.json` and
`docs/cyber-grading/{matrix.md,coverage.csv}`. The inventory above already
marked these "lower-sensitivity," and `assignment-inventory.json` is read
directly by `apps/api/test/cyber-assignments.test.ts` and
`services/lab-orchestrator/test/learning-paths.test.ts` from this exact
path — moving it would have broken grading tests for a file this document
itself ranks below the main exposure. Left exactly as found.

**Remaining exposure, not closed by this pass:**
1. Git history prior to this branch's relocation commit still contains
   every one of the ten files at their old path, in every other worktree
   and clone of this repository, including `main`. Moving a file in a new
   commit does not remove it from history; only a history rewrite
   (`git filter-repo` or equivalent) would, and that was explicitly out of
   scope here, is destructive, and needs the repository owner's decision
   and coordination with everyone holding a clone.
2. `CYBER_INSTRUCTOR_DIR` is wired into local dev compose
   (`docker-compose.yml`, `.env.example`,
   `docker-compose.override.yml.example`) but intentionally **not** into
   `docker-compose.production.yml` — that file was left untouched per this
   task's restriction on changing production. An operator must still set
   `CYBER_INSTRUCTOR_DIR` to a path outside any repository checkout and
   mount it read-only on the real production host before this protection
   takes effect there.
3. `22-interview-readiness.md`, `30-instructor-rubric-consistency.md`, the
   three `audit/*` files, and `18-grading-integrity.md` are now
   repository-exposure-free but still have no application route — they are
   protected only by location, the same way the four materials-API files
   were before `apps/api/src/cyberMaterials.ts` existed. Fine for now; flag
   before anyone builds a feature that assumes they are retrievable through
   the app.
