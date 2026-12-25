# Assignment management
- Verified clean certification checkpoint 5831546f and created feat/assignment-management. Inspected OIDC roles, registry, progress attempts, migration policy and hash routing.
- Added migration 012 and isolated OIDC preview configuration. Assignment data is separate from existing progress.
- Implemented owner-scoped commands, snapshot enrollment, version checks, server evidence and review history.
- Added assignment navigation, instructor management and review, student cards, notifications, and Chicago deadlines.
- Chromium synthetic review workflow passed. Added enrollment snapshots and batched progress queries, plus deadline and authorization tests.
- First disposable DB suite passed 77 API and 155 progress checks. Web suite identified an obsolete six-link expectation. Updated exact navigation contract and added review-limit coverage.
- Updated centralized role policy, restricted links to OIDC, and confirmed all three typechecks. The second database run passed 78 API cases. Added a boundary check for revisions after a deadline.
- Exact navigation test and web suite passed on rerun (346). Added a consolidated roster and typed notification interface. Final browser and regression runs pending.
- Verified 138 catalog entries across nine tracks in Chromium. Checked scheduled release, unauthorized early start, archive, roster changes and retained grades. Captured synthetic instructor and student desktop/mobile images.
- Completed documents 01–09. Final API 79 passed, web 346 passed, progress 155 passed and three gated guard cases passed separately. Web build, three typechecks and both preview health checks passed. Local review ready. Next validate the live sandbox integration under separate authorization and review the release checklist.
- 002A reproduced authorized-session denial, repaired local links and access diagnostics, confirmed 5 certification reloads and separate teacher/student access.
- 002 implemented deadlines by zone, optional practice, live evidence refresh, analytics and safe export. Demo and browser checks passed. See 10-owner-summary-ru and 11-technical-report. Live sandbox remains paused.
- JTT-ASSIGNMENT-003 published one local Week 1 assignment via sandboxed Chrome, verified both recipients, and added filtered progress analytics and reusable assignment templates. See 12-JTT-ASSIGNMENT-003.md. The real lab runtime is paused. An intermittent test setup 401 did not recur in three isolated suite runs or the database rerun.
- JTT-ASSIGNMENT-004 resumed from 5831546f. Isolated PostgreSQL, synthetic OIDC, browser terminal and local Linux Docker runtime ready on 45931–45937. Original preview remains paused for launches.
- Verified real LINUX-001 and LINUX-002 checks, persisted scores 50 then 100, historical credit, deadlines, retries and isolation. Resolved the test issuer port collision. All 653 targeted checks passed across final runs. See 13-JTT-ASSIGNMENT-004.md for evidence and local-only limits.
- JTT-ASSIGNMENT-005 verified live Linux, Networking and offline Terraform evidence. Only the Linux sample qualified for Automatic. Docker remained unavailable. Corrected hybrid CSV reporting and student labels. Regression passed 802 checks across final runs plus browser workflows. See 14-integration-handoff.md and 15-JTT-ASSIGNMENT-005.md. Two older editor screenshots were excluded from the checkpoint for privacy.
- JTT-ASSIGNMENT-006 started from 99c81007. Read-only discovery found 69bf1f95, then the committed 40-lab checkpoint fb44870a and certification adapter 93f62e1a. Used temporary snapshots only.
- Added 10 catalog-aware plans, per-group and weekly analytics, topic gaps and proof migration 013. On the final snapshot, 40 distinct lab passes and two versioned proofs persisted. Hybrid remained pending for 38 labs. See 16-cybersecurity-integration.md and 17-JTT-ASSIGNMENT-006.md. Local preview 45961. Docker remains blocked. No new commit.

JJT-ASSIGNMENT-006A — Assigned exam contract and migration 014 validated locally. See [audit](18-grading-integrity.md) and [summary](19-JJT-ASSIGNMENT-006A.md). Cross-branch exam delivery and live Docker remain pending.
