# Release Readiness — CYBER-EXPANSION-001

> Historical snapshot. See the [updated live audit](13-live-audit.md) for corrections and current grading.

**Record.** 2026-12-24, branch `feat/cybersecurity-labs`, not pushed, not
merged, not deployed, nothing committed — per this task's working rules.

## Verdict: GO for student use of Phase 1 (today's assignment) · CONDITIONAL GO for the Cybersecurity track (Phase 2–3)

### Phase 1 — today's assignment: **GO**

Uses only pre-existing, already-shipped labs (`LINUX-001..004, 006, 007`,
`NET-002, 003, 006`). Nothing was changed in these labs. No new risk.
Deliverable: [01-first-assignment.md](01-first-assignment.md) and
[02-instructor-guide.md](02-instructor-guide.md), ready to send today.

### Phase 2–3 — the 20 new Cybersecurity labs: **CONDITIONAL GO**

What is confirmed:
- 137/137 labs (117 existing + 20 new) load with 0 schema errors.
- 4108 unit/integration tests pass across 5 workspaces, 0 failures.
- 40/40 live-container checks pass (seed script → remediation → requirement),
  across all 20 labs, in a container matching the platform's own Linux
  sandbox base image.
- No verifier, sandboxd, or provider code was changed — the surface area a
  bug could hide in is limited to lab content (YAML + shell) and the three
  small platform-code edits listed below.

What is **not** confirmed, and is the condition on the GO:
- **No lab was run through the actual platform stack** — the real
  `sandboxd`, the real `services/verifier` process reading a real container
  via Docker, the real API serving a real session. The live-container test
  in [10-test-results.md](10-test-results.md) proves the *content* is
  correct; it does not prove the *platform's own plumbing* (session
  creation, `seed_scripts` execution path, verifier RPC, hint unlocking,
  progress recording) behaves identically for this track as it does for
  every other `provider: linux` lab. Nothing in this track's design departs
  from that existing path, but it was not exercised.
- `npm run sandbox:build` was not run, so the shared `:latest` Linux sandbox
  image was not rebuilt with awareness of these new labs' needs. Every
  package these 20 labs rely on (`sudo`, `useradd`/`usermod`, `cron`, `ps`)
  is already in `infrastructure/docker/sandbox-linux.Dockerfile` for other
  labs' sake (`LINUX-002/003`, `LINUX-004`, `LINUX-018`) — no new package was
  required, which is why this risk is believed low rather than unknown.
- `e2e/` Playwright browser tests were not run against this content.

### Recommended condition for removing "conditional": one real session

Before offering these 20 labs to students, start the real stack once (or in
CI) and launch one `CYB-0NN` session per module (4 total — one from each of
CYB-001–005, CYB-006–010, CYB-011–015, CYB-016–020) through the actual
platform: Start Lab → terminal opens → perform the task → Check Solution.
This closes the one gap the live-container test cannot: the platform's own
session/seeding/verification plumbing for this specific new track.

## Platform code changes made (small, reviewed, all covered by tests above)

1. `services/lab-orchestrator/src/lab-definition.ts` — added one
   `OFFICIAL_DOC_HOSTS` entry (`cybersecurity: [...]`).
2. `services/lab-orchestrator/test/learning-paths.test.ts` — added
   `'cybersecurity'` to the hardcoded `devops-engineer` stage-order array.
3. `apps/api/test/learning-paths-api.test.ts` — updated two assertions from
   "1 learning path" to "2," and made one assertion find `devops-engineer`
   by id instead of assuming it is first in the list.

No other `.ts` file was modified. No `.ts` file in `services/verifier`,
`services/sandboxd`, `services/terminal`, or any provider implementation was
touched.

## What was NOT done (explicitly, per the task's working rules)

- Not committed, not pushed, not merged, not deployed.
- No AWS access, no production access, no paid external service.
- `npm install` was run once (node_modules was empty at task start) — a
  local, reversible dev-environment step, not a dependency change
  (`package.json`/`package-lock.json` were not edited).
- No `docker system prune`, no deletion of unrelated Docker resources, no
  disturbance of any other worktree.

## Numbers at a glance

| Metric | Value |
|---|---|
| Labs implemented | 20 (CYB-001–020) |
| Labs automatically graded | 20/20 (100% — every lab has `requirements:` with existing verifier types) |
| Labs live-container tested | 20/20 |
| Labs tested through the real platform stack end to end | 0/20 (the conditional item above) |
| New verifier code required | 0 lines |
| Existing labs reused for Phase 1 | 10 (LINUX-001/002/003/004/006/007, NET-002/003/006/008 reviewed; 10 placed in the assignment) |
| New learning paths | 1 (`cybersecurity-analyst`) |
| Existing flagship path modified | 1 (`devops-engineer`, 1 new optional-mostly stage) |
| Documentation files produced | 12 |
