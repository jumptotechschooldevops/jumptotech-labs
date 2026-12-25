# PLATFORM-INTEGRATION-003 Progress Checkpoint

Worktree: /Users/aisalkyn/jtt-platform-integration-003
Branch: integration/platform-003 (off origin/main a46d99df)
Updated: 2026-12-25 00:11 local

## Phase 1 — Compare implementations
DONE. Baseline: integration/platform-002-claude (flat assignments.ts architecture, 13 commits, full 60-lab cyber port). perf/cyber-003 (Codex) layered in for its unique batched-DB-access/disconnect-survival fix. integration/platform-002's directory-style assignments/{policy,router,service}.ts reviewed (policy.ts has a nice 404-not-403 anti-enumeration pattern) but NOT ported: baseline's route is collection-scoped via SQL `recipients @> ARRAY[...]`/`owner_id=$1` filtering, not an id-based fetch, so there is no equivalent enumeration surface to protect — architecturally not portable without a rewrite, and out of scope per "don't replace the architecture."

## Phase 2 — Isolated integration: DONE
Commits on this branch (oldest first): e5548e30, 615b4d1c, 7c5c6013, 0e3e07ec, 87cde29a, 9edee921, a1c76a07, 56f26469, d14c3b06, 7ba8fc00, 25548340, f6494ed5, 8e9859b9 (baseline port, clean cherry-picks, no conflicts) -> a81aee38 (checkpoint) -> ebd44275 (ported perf/cyber-003's e85a660c batched-access commit, clean auto-merge) -> c6ff090a (FIX: generalized the batched check across all tracks — the ported commit hardcoded 'cybersecurity' as the only track, which would have silently broken terraform-certification/generic assignment access; confirmed via tsc clean) -> 28e52e13 (FIX: two integration tests' minimal access test-doubles lacked the new `allowedWithin` method, causing 500s; added it to both).

## Phase 3 — Database consistency: DONE
Migrations in this worktree: 011_certification, 012_assignments, 013_assignment_evidence, 014_assignment_exams (baseline's numbering kept — no renumbering needed since this worktree never pulled in integration/platform-002's conflicting 011_assignments/012_certification numbering).
- Fresh install + migration ordering + referential integrity: `TEST_DB_PORT=55960 make test-db` — 294 tests passed (pre-existing suites, 001-010 unaffected).
- Full progress-service suite incl. new-migration coverage + rollback-boundary: ran manually against a disposable `postgres:16-alpine` on port 55960 — 156 passed, 3 skipped (0 failed). Confirms 011-014 are covered by `migrations.test.ts`/`migration-rollback-boundary.test.ts` as `ADDITIVE_AFTER_BILLING`.
- Backup/restore/rollback: `bash scripts/db-restore-drill.sh` — **PASSED in 53s**. Checksum-identical fingerprint across backup -> destroy -> fresh server -> restore -> migrate -> app read/write, with all 14 migrations applied and 21 tables restored correctly (confirms assignment_books/assignment_evidence/assignment_exams/certification_progress tables are part of the restorable schema).
- Container torn down after (`docker rm -f jumptotech-labs-manual-test-db`). No shared/production DB touched.

## Phase 4 — Educational content protection: NOT STARTED YET (next)
Must verify apps/api/src/certification/*.ts actually gates student access to answer-key/draft material server-side, not just "unwired in the UI." content/terraform-certification/student/exam*.json needs the same check in THIS worktree's code (inherited via baseline port) — re-verify, don't assume the DRAFT commit messages are accurate.

## Phase 5 — Testing: PARTIALLY DONE, more to do
Completed so far:
- apps/api full unit+integration suite (no DB): 1305 tests, 1096 passed, 208 skipped, 1 failed (`student-session-limit.test.ts`) — confirmed this is a PRE-EXISTING FLAKE under full-suite parallel load (passes in isolation; no commit in this branch touches routes/sessions.ts, app.ts, or config.ts — verified via `git log -- <files>` showing zero hits). Not a regression from this integration.
- apps/api DB-backed assignment/certification/cyber suite: 76/76 passed after the allowedWithin test-double fix.
- apps/web full unit suite: 357/357 passed (0 failed; the scary-looking stack traces in output are from an intentional error-boundary test named "Boom").
- services/progress, services/verifier, services/lab-orchestrator, apps/api, apps/web: all `tsc --noEmit` clean.
Not yet done: Playwright e2e for cybersecurity, "first ten classroom pilot labs" / "two independent synthetic classrooms" scripted check, dashboard recommendations, restricted-plan enforcement, mobile viewport, regression test additions for the two defects found (should add one each).

## Phase 4 — Educational content protection: DONE
Verified `apps/api/src/certification/release.ts`/`router.ts`: hardcoded filenames only (no traversal), `approvedEditions` is empty (route inert by default), answer keys only ever attached post-answer/post-end via `review()`. Verified `apps/api/src/cyberMaterials.ts` + its route in `apps/api/src/routes/admin.ts`: files live outside the repo, O_NOFOLLOW, staff-only `authorize()` gate before any read. No defect found; see PLATFORM-INTEGRATION-003.md §7 for full detail.

## Phase 5 — Testing: DONE (see §5/§6 of PLATFORM-INTEGRATION-003.md for exact counts)
Added regression proof for fix #1 (temporarily reverted it, confirmed `assignments-integration.test.ts` fails without it, restored, reconfirmed passing). Not run: Playwright e2e, classroom-pilot/mobile-viewport scenarios (need a live stack, deferred to Phase 6).

## Phase 6 — Demonstration: DEFERRED (documented, not started)
A ready-made local-preview launcher exists (`docs/assignment-management/08-local-preview-guide.md`). Deliberately not started this session: it requires a long-lived multi-service stack, and this task has twice been killed mid-flight by session limits — starting a live stack this late risked leaving orphaned containers for whoever resumes. See PLATFORM-INTEGRATION-003.md §8 for the exact command, ports, and synthetic accounts.

## Phase 7 — Final report: DONE
PLATFORM-INTEGRATION-003.md written and committed (21c382c3).

## Defects found and fixed this session (real, not fabricated)
1. **Access-check track-hardcoding** (c6ff090a): Codex's batched-access optimization assumed single-track ('cybersecurity'); would have broken terraform-certification/generic assignment access once merged into a multi-track codebase. Fixed to compute one `allowedWithin()` per distinct track.
2. **Test fixtures missing `allowedWithin`** (28e52e13): two integration tests built a minimal access double with only `decide()`; crashed with 500 after fix #1 required the new method. Added it to both fakes.

## Open risks / not yet verified
- content/terraform-certification/student/exam*.json gating (Phase 4, next).
- Whether the DRAFT/"gated off" claims in baseline commit messages (e.g. certification study-center) are actually enforced server-side — must check code, not trust messages.
- Codex's own worktree (jtt-cyber-pilot-012) still has uncommitted changes and is presumably still active — not touched, not re-checked since start of this session.

---

# PLATFORM-INTEGRATION-004 Progress Checkpoint (Phases 1-3, this fork)

Updated after Phases 1-3. **Phase 4 (live demo + real browser) and Phase 5
(final PLATFORM-INTEGRATION-004.md + Russian summary) are explicitly NOT
done by this fork** — the parent session does those directly so it can
drive the browser itself and leave the demo running at the end. HEAD after
this session: `4a9447a1`.

## Phase 1 — Inventory (re-verified, not restated)

- Cybersecurity: **60 labs** confirmed by direct directory count (61 raw minus `track.yaml`).
- Terraform: **50 labs** confirmed the same way (51 raw minus `track.yaml`).
- **Total across all 10 tracks: 214 labs** (ansible 10, aws 11, cicd 10, cs 13, cybersecurity 60, docker 14, kubernetes 19, linux 17, networking 10, terraform 50). `labs/learning-paths/` is config, not a track.
- **Instructor Dashboard / Classroom management is already on `origin/main`** — PRs #129/#134/#135 (`4f8d4e9c`/`7d8d0e81`/`031323ba`), confirmed via `git log origin/main`. This was never a gap; the earlier PLATFORM-INTEGRATION-002 mandate to integrate it was based on a stale assumption.
- Homework/assignments, student submissions, instructor grading+revision: present and working (`apps/api/src/assignments.ts` + `assignmentEvidence.ts`/`assignmentExams.ts`).
- Certification Center: present, deliberately inert (`approvedEditions = Object.freeze({})`).
- Learning paths: present server-side, but the **web UI** consuming it was not track-aware — see Phase 3.
- Still unintegrated (unchanged from 003): `feat/cybersecurity-certification`, `integration/cyber-assignments-001`, `integration/platform-002`'s directory-style assignments module, Codex's `pilot.ts` isolation layer, `fix/tf-security-remediation-002`.

## Phase 2 — Test investigation

- `services/progress` "3 skipped" explained: `test/host-execution-guard.test.ts`'s own self-check, gated by `it.runIf(!optedIn)` — skips by design whenever `hostExecutionAllowed()` is true (as it was this run). Not DB-related, not a regression. Re-ran full suite against disposable `postgres:16-alpine` (port 55961, destroyed after): 156 passed, 3 skipped — matches 003 exactly.
- `student-session-limit.test.ts` flake: re-ran in isolation, **passes** (1/1) — confirms the pre-existing full-suite-load-flake diagnosis.
- `apps/api` 208 skipped, broken down by category: **191** need a real sandbox/container runtime (108 linux + 50 terraform + 10 cicd + 10 ansible catalog-sweep tests, 7 "real Linux sandbox", 4 "real Terraform sandbox", 2 "beta session capacity on real sandboxes"); **17** need real Postgres under `RUN_DB_TESTS=1` (5 named `* against PostgreSQL`, 9 "assigned exam transaction" concurrency, 3 other concurrency/integration tests). 191+17=208 exactly. All intentional, none dead/stale.
- No new regressions found beyond what the 003 session already fixed.

## Phase 3 — UX defects (all 7 investigated against real code)

| # | Item | Verdict |
|---|---|---|
| 1 | Cyber students get DevOps recommendations | Confirmed & fixed — `FLAGSHIP_PATH_ID` hardcoded on Dashboard/Progress |
| 2 | Wrong next-lab after a cyber lab | Confirmed & fixed — same cause, in WorkspacePage's post-completion panel |
| 3 | Completed homework still shows a countdown | Confirmed & fixed — countdown text was unconditional on `w.complete` |
| 4 | New assignments below completed ones | Confirmed & fixed — task list had no sort at all |
| 5 | Notifications oldest-first | Confirmed & fixed, regression-proven (reverting the sort turns the new test red) |
| 6 | Retry opens an empty submission form | Confirmed & fixed — reframed: the form is correctly blank for a new attempt, but the feedback explaining *why* (History) was oldest-first and collapsed by default on retry. Reversed to newest-first, auto-opens on a pending revision. |
| 7 | Instructor lands on student dashboard | Confirmed & fixed — root route always resolved to the generic dashboard with zero role check; INSTRUCTOR/ADMIN now redirect to the Assignments page's staff view. |

Fix commit: `4a9447a1`. `apps/web`: `tsc --noEmit` clean, **358/358** vitest
passing (357 pre-existing + 1 new regression test, item #5 — the only one
with a pure-function surface cheap enough to unit-test directly in the time
available). Items #1/2/3/4/6/7 are verified by typecheck + the full existing
suite still passing, not by a new dedicated test each — stated plainly
rather than overclaiming coverage. All existing DevOps-track behavior
preserved (same default path, same dashboard for DevOps students).

## Confirmed boundaries respected (this fork)

Nothing pushed, merged, or deployed. Only this worktree was modified. Other
worktrees were read via `git log`/`git show` only. Disposable Postgres
container (`jtt-p004-pg`, port 55961) stopped and removed after use.

---

# PLATFORM-INTEGRATION-004 Progress Checkpoint (Phase 4-5, parent session)

## Phase 4 — Live demo: DONE, with one disclosed limitation
- Chrome extension bridge unavailable ("not connected") — no automated browser verification performed, stated honestly in PLATFORM-INTEGRATION-004.md rather than fabricated.
- Cleared one genuinely orphaned, client-less disposable Postgres cluster blocking port 45914 (clean `pg_ctl stop`, verified no connections first); left all real active demos (`jtt-tf50-demo-*`, `career-ai-*`) untouched.
- Launched `scripts/assignment-management/preview.sh` — confirmed live via curl (health: labsLoaded 214, postgres durable).
- Seeded 4 additional synthetic students (student-four..seven) into the disposable DB to meet the requested roster (1 instructor, 5 cyber students, 1 devops student, 1 fresh zero-progress cyber student).
- Opened http://127.0.0.1:45911/#/assignments in real Chrome via `open -a "Google Chrome"` for manual walkthrough. Left running as requested.
- Disclosed: this preview profile runs with LAB_LAUNCHES_PAUSED=true and every sandbox provider disabled — real terminal / technical verification cannot be demonstrated in this profile regardless of browser access; not attempted, not faked.

## Phase 5 — Final report: DONE
PLATFORM-INTEGRATION-004.md written (not yet committed as of this checkpoint write — commit next).
