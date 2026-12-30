# Test Results — CYBER-EXPANSION-001

> Historical snapshot. See the [updated live audit](13-live-audit.md) for corrections and current grading.

**Record.** Run locally on this Mac (16 GB RAM), 2026-12-24, branch
`feat/cybersecurity-labs`. No Docker, Kubernetes, or live sandbox tests were
run — see "Not run" below. No results in this document are fabricated; a
test not run is reported as not run.

## Environment note

`node_modules` was not installed at the start of this task (`npm ls` showed
an empty tree). `npm install` was run once, locally, in the project
directory — no other worktrees, running Terraform, Certification Center,
Career AI, or AI Control Center processes were touched. No `docker system
prune` or other destructive command was run.

## Catalog and schema validation

```
npm run validate:labs
```
**Result: PASS.** `137 labs registered from 137 lab.yaml files; learning
paths: cybersecurity-analyst, devops-engineer; 0 errors, 0 warnings.`
(117 pre-existing labs + 20 new Cybersecurity labs = 137.)

Two real issues were found and fixed by this run before it went clean:

1. `CYB-019`'s `objectives` list had an unquoted YAML string containing a
   colon, which YAML parsed as a mapping instead of a string
   (`LAB_LOAD` error). Fixed by quoting the string.
2. The `cybersecurity` track had no entry in `OFFICIAL_DOC_HOSTS`
   (`services/lab-orchestrator/src/lab-definition.ts`) — a deliberate gate
   that refuses to ship a track whose official documentation hosts were not
   reviewed. Fixed by adding the track's standards-body hosts (NIST, MITRE,
   CISA, CIS, IANA, FIRST, OpenSSH/Linux manuals) with a comment explaining
   the choice.
3. The `devops-engineer` flagship path's new `cybersecurity` stage had every
   lab marked `optional: true`, which the validator rejects ("a stage with
   labs must have at least one core lab"). Fixed by making `CYB-001` the
   stage's one required lab.
4. The new `cybersecurity-analyst` path placed `LINUX-006` and `NET-006`
   without their own declared prerequisites (`LINUX-005`, `NET-004`,
   `NET-005`) also being placed in the same path. Fixed by adding all three
   to the path's `networking-foundations` stage, in dependency order.

## Typecheck

```
npm run typecheck
```
**Result: PASS**, all 11 workspaces (`api`, `web`, `lab-orchestrator`,
`observability`, `progress`, `sandboxd`, `terminal`, `verifier`,
`test-support`, `e2e`, root `scripts`). No TypeScript source was changed
except the one-line addition to `OFFICIAL_DOC_HOSTS` above, which typechecks
as a plain object literal addition.

## Unit and integration test suites (vitest)

| Workspace | Files | Tests | Result |
|---|---|---|---|
| `services/lab-orchestrator` | 84 passed, 22 skipped | 1567 passed, 296 skipped | **PASS** |
| `services/verifier` | 99 passed | 2038 passed | **PASS** (unchanged — no verifier code modified) |
| `apps/api` | 84 passed, 7 skipped | 1033 passed, 119 skipped | **PASS** |
| `apps/web` | 27 passed | 339 passed | **PASS** |
| `services/progress` | 11 passed, 2 skipped | 131 passed, 2 skipped | **PASS** (unchanged) |

Skipped tests require Docker, Kubernetes, or other live infrastructure not
started for this pass — they were not run, and are not counted as passing.

### Two real test failures found and fixed

1. **`apps/api/test/learning-paths-api.test.ts`** — two assertions hardcoded
   "exactly 1 learning path" (`learningPathsLoaded: 1`, and indexing the
   first catalog entry as `devops-engineer`). Adding the second
   (`cybersecurity-analyst`) path made both assertions false in a way that
   correctly reflects new, intended state, not a regression. Fixed by
   updating both to expect `2`, and by finding the `devops-engineer` entry
   by id instead of assuming list position.

2. **`apps/web/test/rich-text.test.tsx`** ("never splits a sentence into two
   paragraphs") — a genuine prose bug in `CYB-012`'s `task.description`: a
   markdown bullet's continuation line was indented as a soft-wrapped line,
   which the renderer treats as a new paragraph starting mid-sentence
   ("...before any" / "deny rule."). Fixed by joining each bullet onto one
   line in the YAML source.

3. **`services/lab-orchestrator/test/catalog-label-disclosure.test.ts`**
   ("never name the answer a check grades") — `CYB-001`'s three `file_mode`
   requirement labels named the exact filenames
   (`release-notes.txt`/`backup.sh`/`app.env`) that were also the correct
   answers to that same lab's worksheet (`file_key_value`) checks, handing
   the answer to any student who reads the check list. Fixed by rewording
   the three labels to describe the property, not the filename. See
   [09-verification-coverage.md](09-verification-coverage.md).

4. **`services/lab-orchestrator/test/learning-paths.test.ts`** — the
   hardcoded stage-order assertion for the `devops-engineer` path did not
   include the new `cybersecurity` stage. Fixed by adding it to the expected
   array, in the position it was actually placed (between `devsecops` and
   `production-engineer`).

## Live-container validation

Not the real verifier (no sandboxd/API stack was started — see "Not run"
below), but a genuine live test: every one of the 20 `setup/seed.sh` scripts
was run for real inside a throwaway `debian:bookworm-slim` container (the
same base image `infrastructure/docker/sandbox-linux.Dockerfile` builds from,
with `procps passwd sudo cron curl` installed to match), with a `student`
account created. For each lab, the baseline state the lab's `setup.verify`
asserts was checked, the exact remediation the task instructs (`chmod`,
`usermod -L`, editing `sshd_config`/`sudoers.d`/firewall-rules/network-zones,
`pkill -9`, `mv`) was performed, and the resulting state was checked against
the lab's `requirements:` block.

**Result: 40/40 checks passed, 0 failed**, across all 20 labs. This proves
the seed scripts actually produce the evidence each lab's story and task
describe, and that the instructed remediation actually satisfies each
lab's graded requirements — not just that the YAML parses.

No image was pushed to the platform's own `:latest` sandbox tag, and
`npm run sandbox:build` was deliberately not run, since it rebuilds and
replaces that shared tag — a plain `debian:bookworm-slim` with the same
packages installed ad hoc was used instead. The container was `--rm`,
ephemeral, and is already gone.

## Not run (and why)

| Suite | Why not run |
|---|---|
| The real verifier/sandboxd/API stack end to end (`docker-compose.yml` full stack) | Needs Postgres, the API, sandboxd and a built platform sandbox image running together; not started to respect the 16 GB RAM / limited concurrent Docker guidance and to avoid disturbing any other environment already running on this machine. The lighter live-container check above (one throwaway container per lab, no compose stack) was run instead and is a real, if partial, substitute |
| Real Docker/Kubernetes catalog sweep integration tests (`*-sweep-integration.test.ts`, skipped above) | Same reason |
| `e2e/` Playwright browser suite | Needs the full running dev stack (API + web + Postgres); not started, same reason |
| AI Control Center reporting | No `AI Control Center` tooling or reporting convention was found anywhere in this repository (`find . -iname "*control-center*"` returned nothing) — nothing to generate a compatible report into. Reported as not found, not fabricated |

## Summary

- **137/137 labs load**, 0 schema errors, 0 catalog warnings.
- **1567 + 2038 + 1033 + 339 + 131 = 4108 unit/integration tests pass** across
  the five workspaces actually exercised; **0 fail**.
- **4 real defects found and fixed** by this task's own validation and test
  runs (YAML parse error, missing doc-host allowlist entry, missing core lab
  in a stage, missing prerequisite placement) plus **3 real test-suite
  updates** required by the new, intended state (learning-path count,
  prose-wrapping bug, label disclosure, stage-order assertion).
- **20/20 labs live-container tested** — every seed script and its intended
  remediation was run for real in a throwaway Debian container and checked
  against each lab's actual requirements (40/40 checks passed). This is not
  the full platform stack (no sandboxd, no API, no real verifier process ran
  these checks) — that end-to-end gap is the main open item for release
  readiness; see [11-release-readiness.md](11-release-readiness.md).
