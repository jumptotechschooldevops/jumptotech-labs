# PLATFORM-INTEGRATION-003

Local-only integration candidate. Worktree: `/Users/aisalkyn/jtt-platform-integration-003`, branch `integration/platform-003`, based on `origin/main@a46d99df` (PR #227, Terraform frozen at 50 labs). Nothing pushed, merged into main, or deployed. No other worktree modified; Codex's `jtt-cyber-pilot-012` and the other concurrent session's `jtt-integration-002` were read via `git show`/`git log` only.

## 1. Selected baseline and justification

Baseline: `integration/platform-002-claude` (a prior session's attempt, 13 commits). Chosen over the alternatives because:
- It already uses the same flat-file architecture (`apps/api/src/assignments.ts`, `assignmentEvidence.ts`, `assignmentExams.ts`) as the original `feat/assignment-management` source branch — no architecture migration needed.
- It is the only candidate with a complete 60-lab cybersecurity port, grading-integrity model, and instructor-review gates.
- `integration/platform-002` (the other concurrent session) had only 2 commits and an uncommitted, materially less complete certification scaffold with a conflicting migration numbering (011_assignments/012_certification vs. this baseline's 011_certification/012_assignments). Its unique asset — a deliberately-designed 404-not-403 anti-enumeration policy in `assignments/policy.ts` — was reviewed and found **not portable**: the baseline's route is collection-scoped via SQL (`recipients @> ARRAY[...]`), with no id-based fetch route, so there is no equivalent enumeration surface to protect.
- `perf/cyber-003` (Codex) was not used as the baseline (it hard-coded a single-track, cybersecurity-only scope throughout `pilot.ts`/`index.ts`/`app.ts`) but its last commit's performance fix was cherry-picked in isolation (see §2).

## 2. Integrated commits and functionality (exact SHAs, on `integration/platform-003`)

| SHA | Summary | Source |
|---|---|---|
| e5548e30 | Terraform certification content bank (DRAFT, unwired) | platform-002-claude |
| 615b4d1c | Terraform study-center engine (DRAFT, gated off) | platform-002-claude |
| 7c5c6013 | classroom assignment management core | platform-002-claude |
| 0e3e07ec | grading-integrity evidence model (`assignmentEvidence.ts`) | platform-002-claude |
| 87cde29a | classroom email lookup, activity analytics, homework overview | platform-002-claude |
| 9edee921 / a1c76a07 / 56f26469 | 60 cybersecurity labs (20+40+final hardening) | platform-002-claude |
| d14c3b06 | integrate 60 cyber labs with evidence + instructor review gates | platform-002-claude |
| 7ba8fc00 | validate historical evidence, classroom release readiness | platform-002-claude |
| 25548340 | verify grading evidence, preserve instructor review gates | platform-002-claude |
| f6494ed5 | educational quality remediation CYB-001-050 | platform-002-claude |
| 8e9859b9 | restrict instructor materials, validate five-student pilot | platform-002-claude |
| a81aee38 | checkpoint commit | this session |
| **ebd44275** | batched transactional assignment access + DB-disconnect survival | **perf/cyber-003 (Codex), cherry-picked** |
| **c6ff090a** | **DEFECT FIX**: generalized the batched access check across every track (the ported commit hardcoded `'cybersecurity'`, which would have silently denied access to terraform-certification/generic tracks) | this session |
| **28e52e13** | **DEFECT FIX**: two integration tests' minimal `access` test-doubles lacked the new `allowedWithin` method, crashing the route with a 500 | this session |
| 732c039e | checkpoint commit | this session |

Functionality now present in this worktree: classroom/assignment creation, distribution, submission, automated + instructor-review grading, grading-evidence model, 60-lab cybersecurity catalog with per-lab rubrics, terraform-certification content (gated, inert by default), transactional batched access checks resilient to DB disconnects, instructor-material separation (`/cyber-materials/:id`, staff-only, files outside the repo).

## 3. What remains unintegrated, and why

- **Codex's pilot-isolation layer** (`pilot.ts`, `checkPilot`/`checkScope`, admission-email allowlisting, `API_LOOPBACK_ONLY`) — deliberately not ported. It's a narrower, single-track variant of functionality this baseline already provides more generally; porting it would reintroduce the single-track assumption this session just removed. Left entirely in Codex's workspace, untouched.
- **`integration/platform-002`'s directory-style assignments module** (`policy.ts`/`router.ts`/`service.ts`) — not merged; reviewed for unique business logic, found none applicable (see §1). Its migration `011_assignments.sql`/`012_certification.sql` numbering was **not** adopted — no conflict exists in this worktree because that code was never pulled in.
- **`feat/cybersecurity-certification`** and **`integration/cyber-assignments-001`** (the two other "orphan" cyber/assignment rewrites identified in the prior audit) — not touched this session at all; still require the cherry-pick/port treatment the original audit recommended, not a wholesale merge.
- **Phase 6 live demonstration** — not started (see §8).

## 4. Migration reconciliation

Final numbering in this worktree (no change needed from the baseline — it was already internally consistent and never collided with anything actually merged):

| # | File | Origin |
|---|---|---|
| 011 | `011_certification.sql` | platform-002-claude |
| 012 | `012_assignments.sql` | platform-002-claude |
| 013 | `013_assignment_evidence.sql` | platform-002-claude |
| 014 | `014_assignment_exams.sql` | platform-002-claude |

001–010 are untouched (already on main). The conflicting numbering seen in `integration/platform-002` (011_assignments/012_certification) never entered this worktree, so there was nothing to renumber here — it only becomes a problem if someone later tries to merge *that* branch too; this worktree's existence doesn't resolve that branch's own conflict, it just avoids inheriting it.

Verification performed (all against disposable `postgres:16-alpine`, synthetic data, torn down after use, no shared/production DB touched):
- `TEST_DB_PORT=55960 make test-db`: 294 tests passed.
- Manual run of `services/progress` full suite against the same disposable DB: 156 passed, 3 skipped, 0 failed — covers fresh-install migration (001→014), ordering, and `ADDITIVE_AFTER_BILLING` rollback-boundary checks for 011–014.
- `bash scripts/db-restore-drill.sh`: **PASSED in 53s**. Backup → destroy → fresh server → restore → migrate → app read/write, checksum-identical fingerprint, 21 tables restored (including `assignment_books`, `assignment_evidence`, `assignment_exams`, `certification_progress`), migration state 14 applied / 0 pending / 0 modified / 0 unknown.

## 5. Exact test counts

| Suite | Result |
|---|---|
| `apps/api` full unit+integration (no DB) | 1096 passed, 208 skipped, **1 failed** (see below), 1305 total |
| `apps/api` DB-backed assignment/certification/cyber suite | 76/76 passed (after fix 28e52e13) |
| `apps/web` full unit suite | 357/357 passed |
| `services/progress` full suite (disposable DB) | 156 passed, 3 skipped |
| `make test-db` (standard persistence suites) | 294 passed |
| `tsc --noEmit`: apps/api, apps/web, services/progress, services/verifier, services/lab-orchestrator | all clean |
| `scripts/db-restore-drill.sh` | PASSED |

The 1 failure (`test/student-session-limit.test.ts`, "per-student refusals are told apart from the platform being full") was investigated: it passes in complete isolation, and zero commits on this branch touch `routes/sessions.ts`, `app.ts`, or `config.ts` (verified with `git log --oneline -- <files>` across every integrated commit). Confirmed as a **pre-existing flake under full-suite parallel load**, not a regression from this integration.

Not run this session (explicitly, not fabricated): Playwright e2e for cybersecurity (script exists — `scripts/assignment-management/browser.mjs`, `scripts/cyber-query-practice.mjs` — needs a live local preview stack, see §8); "first ten classroom pilot labs" / "two independent synthetic classrooms" as a distinct scripted scenario (no dedicated harness found; would need to be composed from the existing classroom scripts); mobile-viewport compatibility (no existing harness found for this specific concern); dashboard recommendation accuracy beyond what unit tests already assert.

## 6. Confirmed defects found and fixed

1. **Track-hardcoded access check** (`c6ff090a`). Codex's performance optimization batched the per-lab `access.decide()` calls into one `access.allowedWithin(tx, ids, 'cybersecurity')` call — correct for its own narrow single-track pilot, but wrong once merged into this multi-track codebase: it would have silently denied all terraform-certification and generic-assignment access. **Regression-proven**: reverting just this fix (keeping everything else) turns a passing `linux`-track test into a failure (400 instead of 200) — verified directly this session, then the real fix was restored and reconfirmed passing.
2. **Test fixtures missing the new interface method** (`28e52e13`). Two integration tests constructed a minimal `access` double implementing only `decide()`; after fix #1 required `allowedWithin()`, both crashed the route with an uncaught `TypeError` surfaced as an HTTP 500. Added the method to both fakes.

No other defects were found in the areas tested. The certification/instructor-material authorization review (§7) found the existing controls already correct — no fix was needed there.

## 7. Educational content protection (Phase 4)

Investigated whether `content/terraform-certification/student/exam*.json` (which does contain embedded answer keys) could leak to students or be exposed as instructor-only material. Findings, read directly from `apps/api/src/certification/release.ts` and `router.ts`:
- `read(name)` only ever takes **hardcoded literal filenames** from server code — never user input. No path-traversal surface.
- `approvedEditions` is `Object.freeze({})` — **empty** — so `approvedEdition()` always returns `undefined` today; the certification route only activates in a tightly-scoped local preview mode gated by exact issuer/origin/env matches (`CERT_LOCAL`, loopback-only OIDC issuer).
- Answer-key fields (`correct`/`incorrect`/`explanation`/`reference`) are only attached to a response via `review()`, itself gated by `ensure(a.ended || (!a.deadline && a.answers[id]), 403, ...)` — a student only sees the answer to a question after they've answered it and the attempt has ended, standard exam-review behavior, not a leak of draft material.
- No `express.static` or other static-file route ever serves `content/`.
- Separately, cybersecurity instructor materials (`apps/api/src/cyberMaterials.ts`, route `/cyber-materials/:id` in `apps/api/src/routes/admin.ts`) are: stored **entirely outside the repository** (`CYBER_INSTRUCTOR_DIR`, must be an absolute path, no in-repo fallback), opened with `O_NOFOLLOW`, size-capped, and the route itself requires `authorize(req.user, 'assignments:manage').allowed` before any read. No defect found; the "DRAFT/gated" claims in the baseline's commit messages were verified against actual code, not taken on faith.

The specific exposure concern raised in the prior recovery inspection (raw exam JSON with "no visible server-side gate") applied to `integration/platform-002`'s incomplete, uncommitted scaffold, not to the code that is actually in this worktree — this baseline's gating was already in place and is confirmed working as described.

## 8. Release blockers remaining

- **Live demonstration (Phase 6) not run.** A documented, self-contained local-preview launcher already exists (`docs/assignment-management/08-local-preview-guide.md`: `bash scripts/assignment-management/preview.sh`, ports 45911–45915, synthetic accounts `coach`/`coach-two`/`student-one`/`student-two`/`student-three`, no real credentials). Starting it was deliberately deferred this session: it requires a multi-service local stack staying up for the duration of a manual walkthrough, and the two prior attempts at this integration task were both killed mid-flight by session limits — leaving a live stack running at the moment of an unplanned termination would orphan containers/ports for whoever picks this up next. Recommend running it as its own short, dedicated session.
- **Playwright e2e for cybersecurity/assignments** not run this session (needs the same live stack).
- **`feat/cybersecurity-certification`** and **`integration/cyber-assignments-001`** unique content still not ported onto this trunk.
- **Terraform sandbox CVE remediation** (`fix/tf-security-remediation-002`, 1 Critical + 27 High per the original audit) is unrelated to this integration and still outstanding on its own branch — this session did not touch it (out of scope: this session's mandate was dashboard/assignment/cyber/certification, not Terraform security).
- Migration numbering conflict in `integration/platform-002` (011/012 swapped vs. this worktree) is **not** resolved by this work — it only matters if that branch is separately brought in later; flagged for whoever does that.

## 9. Private-pilot readiness verdict

**Conditional readiness for a private pilot of assignment management + the 60-lab cybersecurity track**, pending: (a) the live local-preview walkthrough (§8) actually being run and observed once, since every automated test here uses synthetic HTTP clients, not a real browser session; (b) a decision on whether to also pull in the two orphan cyber/assignment branches before pilot, or defer them. Certification (terraform + cybersecurity) is **not** pilot-ready — it is deliberately inert (`approvedEditions` empty) and has no approved content pinned.

## 10. Production readiness verdict

**Not production ready.** This is a local, unpushed integration candidate on a throwaway branch. Beyond the live-demo gap: no code here has been reviewed by a human, no PR exists, the Terraform CVE blocker (separate branch) is still open, and the two other cyber/assignment rewrites (certification UI, cyber-assignments-001's load-test findings) haven't been reconciled. This worktree is a validated *candidate* for that work, not a release.
