# PLATFORM-INTEGRATION-004

Continuation of PLATFORM-INTEGRATION-003 in the same worktree (`/Users/aisalkyn/jtt-platform-integration-003`,
branch `integration/platform-003`). Nothing pushed, merged into main, or deployed. No other worktree modified.

## 1. Inventory (Phase 1 — re-verified, not restated from memory)

| Track | Labs |
|---|---|
| Cybersecurity | **60** (confirmed by direct directory count) |
| Terraform | **50** (confirmed by direct directory count; frozen, unmodified) |
| Ansible | 10 |
| AWS | 11 |
| CI/CD | 10 |
| Computer Science | 13 |
| Docker | 14 |
| Kubernetes | 19 |
| Linux | 17 |
| Networking | 10 |
| **Total** | **214** across 10 tracks |

Feature presence:

| Feature | Status | Evidence |
|---|---|---|
| Instructor Dashboard / Classroom management | **Already on `origin/main`** (PRs #129/#134/#135) | Not a gap at all — the earlier PLATFORM-INTEGRATION-002 mandate to "integrate" it was based on a stale assumption; it never needed porting into this worktree in the first place |
| Homework/assignments | Present | `apps/api/src/assignments.ts` |
| Student submissions | Present | same module + `assignmentEvidence.ts` |
| Instructor grading + revision workflow | Present | `assignmentEvidence.ts`, review/revision routes |
| Certification Center | Present, deliberately inert | `approvedEditions = Object.freeze({})` in `certification/release.ts` |
| Content protection | Present and verified correct | see PLATFORM-INTEGRATION-003.md §7 |
| Learning paths | Present server-side; web UI was **not track-aware** until this session's Phase 3 fix | see §3 below |

Still unintegrated (unchanged from 003): `feat/cybersecurity-certification`, `integration/cyber-assignments-001`, `integration/platform-002`'s directory-style assignments module, Codex's `pilot.ts` isolation layer, `fix/tf-security-remediation-002` (Terraform CVE remediation, separate branch, out of this mandate's scope).

## 2. Test failures investigated (Phase 2)

- **3 skipped `services/progress` tests**: all one test file's own self-check (`host-execution-guard.test.ts`, `it.runIf(!optedIn)`), skip by design, not DB-related, not a regression.
- **1 unstable `apps/api` test** (`student-session-limit.test.ts`): re-run in isolation — passes. Confirmed pre-existing full-suite-load flake; zero commits on this branch touch the files it depends on.
- **208 skipped `apps/api` tests**: broken down exactly — 191 need a real sandbox/container runtime (108 linux + 50 terraform + 10 cicd + 10 ansible catalog-sweep + 7 "real Linux sandbox" + 4 "real Terraform sandbox" + 2 beta-capacity-on-real-sandboxes), 17 need real Postgres under `RUN_DB_TESTS=1`. All intentional gates for this no-infra test run; none dead/stale.
- No new regressions found.

## 3. UX defects (Phase 3) — all 7 investigated against real code, all 7 confirmed and fixed

| # | Item | Verdict / fix |
|---|---|---|
| 1 | Cyber students get DevOps recommendations | Confirmed — `FLAGSHIP_PATH_ID` was hardcoded in Dashboard/Progress. Fixed to resolve the path from the student's actual enrolled track. |
| 2 | Wrong next-lab after a cyber lab | Same root cause, in `WorkspacePage`'s post-completion panel. Fixed. |
| 3 | Completed homework still shows a countdown | Countdown text was rendered unconditionally regardless of `w.complete`. Fixed. |
| 4 | New assignments appear below completed ones | List had no sort at all. Fixed: incomplete-first, then by due date. |
| 5 | Notifications oldest-first | Fixed; **regression-proven** — reverting the sort turns the new unit test red. |
| 6 | Retry opens an empty submission form | Reframed after investigation: the blank form on a new attempt is correct behavior; the actual bug was the revision-feedback history being oldest-first and collapsed by default on retry. Fixed: newest-first, auto-expanded when a revision is pending. |
| 7 | Instructor lands on the generic student dashboard | Root route had zero role check. Fixed: INSTRUCTOR/ADMIN now redirect to the staff Assignments view. |

Fix commit `4a9447a1`. `apps/web`: `tsc --noEmit` clean, **358/358** vitest passing (357 pre-existing + 1 new regression test for item #5). Items #1/2/3/4/6/7 are verified by typecheck + the full existing suite still passing, **not** by a new dedicated test each per item — stated plainly rather than overclaiming coverage. All existing DevOps-track behavior and dashboards are unchanged.

## 4. Live local demo (Phase 4) — what was and wasn't verified, stated honestly

**Browser automation tool unavailable this session**: the Chrome extension bridge (`mcp__claude-in-chrome`) reported "not connected" when invoked. No automated click-through, no screenshots, no programmatic evidence of the UI flows was collected. This is stated plainly rather than fabricated — **no test result below should be read as a browser-verified pass.**

What **was** done and verified with real evidence:

- Found and resolved a port conflict first: an orphaned, client-less disposable Postgres cluster from an earlier dead session was occupying port 45914 (the preview script's fixed Postgres port). Confirmed via `lsof` that nothing was connected to it, stopped it cleanly with `pg_ctl ... stop` (not `kill -9`), then launched the real preview stack. All genuinely active demos found on this machine (`jtt-tf50-demo-*`, `career-ai-*`, `jumptotech-career-ai-*` Docker containers) were left untouched.
- Launched `bash scripts/assignment-management/preview.sh` from this worktree. Confirmed live via `curl`:
  - `GET /health` → `{"ok":true, ...}`, `labsLoaded: 214`, `progress.store: postgres, durable: true`.
  - `GET /` (web) → HTTP 200.
- **Important, disclosed limitation of this specific preview profile**: it deliberately runs with `LAB_LAUNCHES_PAUSED=true` and every sandbox provider disabled (`LINUX_PROVIDER_ENABLED=false`, `TERRAFORM_PROVIDER_ENABLED=false`, `DOCKER_TRACK_ENABLED=false`, `ANSIBLE_PROVIDER_ENABLED=false`, `CICD_PROVIDER_ENABLED=false`, `SANDBOX_CONTAINER_BINARY=/usr/bin/false`). This is the preview script's own design (documented safety choice for a lightweight assignment-management demo), not something this session changed. **Consequence: "real terminal" and "technical verification" against an actual running sandbox cannot be demonstrated through this preview profile at all, regardless of browser access.** Doing so would require a heavier stack (the kind `jtt-tf50-demo-*` already runs for Terraform) — out of scope for this session's time budget and not attempted, rather than faked.
- Seeded the requested synthetic roster directly in the preview's disposable database (same SQL convention the script itself uses, same disposable DB, no shared/production DB touched):

| Role | Username | Notes |
|---|---|---|
| Instructor | `coach` | plus `coach-two`, seeded by the script itself |
| Cybersecurity students (5) | `student-one`, `student-two`, `student-three`, `student-four`, `student-five` | first three seeded by the script, four/five added this session |
| DevOps student (1) | `student-six` | added this session |
| Fresh cybersecurity student, zero progress (1) | `student-seven` | added this session; has no progress/submission rows by construction |

- Opened `http://127.0.0.1:45911/#/assignments` in the actual local Chrome browser (`open -a "Google Chrome" ...`) so a human can drive the manual walkthrough this session could not automate.

What was **not** verified this session (explicitly, not silently skipped): login, lab launch, real terminal, technical verification, homework creation/publication, submission, revision request, resubmission, grading/feedback, progress persistence across restart — **none of these were exercised through the UI**. They require either the browser tool (unavailable) or a human driving the session that's now left open in Chrome.

### Exact local URLs and synthetic credentials (for manual acceptance testing)

- Assignments app: **http://127.0.0.1:45911/#/assignments**
- API health: **http://127.0.0.1:45912/health**
- Sign in with a bare username (no password, no real credential, local fixture only): `coach` (instructor) or any of `student-one` through `student-seven` (students). Use a private/incognito window for a second simultaneous identity.
- The stack is **left running** as requested. Stop it with Ctrl-C in its launching terminal, or `pg_ctl -D /private/tmp/jtt-assign.DyoZpUyf/db stop` + killing the `node`/`vite` processes if the terminal is gone. Disposable DB directory: `/private/tmp/jtt-assign.DyoZpUyf` (do not commit anything from it).

## 5. Final verdicts

- **Private pilot readiness**: unchanged from PLATFORM-INTEGRATION-003 — conditionally ready for assignment management + the 60-lab cybersecurity track *pending an actual observed human walkthrough*, which still has not happened (this session could not supply it; a human now has the stack open in Chrome to do it). The 7 UX fixes in this session remove concrete friction that would have been visible in that walkthrough. Certification is still deliberately not pilot-ready (inert by design).
- **Production readiness**: **not production ready**, unchanged reasons as PLATFORM-INTEGRATION-003 §10 (no human code review, no PR, Terraform CVE blocker open on its own branch, two orphan cyber/assignment branches unreconciled) — plus now also: no sandbox-provider-enabled environment has ever been exercised against this integrated code, only the provider-disabled preview profile.
- **Recommended next steps**:
  1. Have a human use the Chrome window left open (`http://127.0.0.1:45911/#/assignments`, credentials above) to manually walk the full assignment lifecycle once — this is the single biggest remaining gap in this candidate's verification.
  2. Re-run this same walkthrough with the Chrome extension bridge connected, in a dedicated short session, to get real automated/screenshot evidence instead of relying on a manual pass.
  3. Separately validate "real terminal + technical verification" against a provider-enabled stack (e.g. the existing `jtt-tf50-demo-*` pattern), since the assignment-management preview profile cannot and was never meant to demonstrate that.
  4. Carry forward the still-open items from PLATFORM-INTEGRATION-003 §8 (orphan cyber/cert branches, Terraform CVE branch) unchanged.
