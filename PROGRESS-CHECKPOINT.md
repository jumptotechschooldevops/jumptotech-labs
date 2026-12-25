# PLATFORM-INTEGRATION-003 Progress Checkpoint

Worktree: /Users/aisalkyn/jtt-platform-integration-003
Branch: integration/platform-003 (off origin/main a46d99df)

## Phase 1 — Compare implementations
DONE (built on prior recovery inspection + grounding facts supplied). Baseline chosen: `integration/platform-002-claude` (13 commits, flat assignments.ts architecture, full 60-lab cyber port, DRAFT-gated certification content).

## Phase 2 — Isolated integration
IN PROGRESS.
- Step A DONE: cherry-picked all 13 commits from integration/platform-002-claude cleanly, no conflicts. New SHAs on this branch: e5548e30, 615b4d1c, 7c5c6013, 0e3e07ec, 87cde29a, 9edee921, a1c76a07, 56f26469, d14c3b06, 7ba8fc00, 25548340, f6494ed5, 8e9859b9.
- Step B NEXT: port perf/cyber-003 (Codex, jtt-cyber-pilot-012, commits cdebc2e4/3e11352e/e85a660c) batched-DB-access + disconnect-survival logic and its unique tests. Not started yet.
- Step C NEXT: review integration/platform-002's directory-style assignments/service.ts for any business logic missing from the flat-file baseline; port only missing behavior, don't replace architecture.

## Phase 3 — Database consistency
NOT STARTED. Migrations currently in this worktree (inherited from baseline, unchanged numbering): 011_certification.sql, 012_assignments.sql, 013_assignment_evidence.sql, 014_assignment_exams.sql. Need to decide if any renumbering is needed once perf/cyber-003 content is ported (it had its own migration-adjacent test changes to migration-rollback-boundary.test.ts/migrations.test.ts — check for a migration file of its own, re-verify, not yet checked in this session).

## Phase 4 — Educational content protection
NOT STARTED. Must check apps/api/src/certification/*.ts (ported, currently DRAFT/gated-off per baseline commit messages) for actual server-side authorization before trusting the "gated" claim.

## Phase 5 — Testing
NOT STARTED.

## Phase 6 — Demonstration
NOT STARTED.

## Phase 7 — Final report
NOT STARTED.

## Open questions / risks
- Baseline's own commit messages (e.g. "validate five-student pilot") are unverified claims from a prior session; must independently confirm via actual test runs in Phase 5, not trust text.
- content/terraform-certification/* raw student exam JSON files were flagged as a risk in the OTHER session's worktree; need to check whether the baseline (which this branch now has) has the same raw-file exposure or has it properly gated.
