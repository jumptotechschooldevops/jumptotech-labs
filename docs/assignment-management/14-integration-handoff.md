# JTT-ASSIGNMENT-005 • Engineering handoff

2026-12-24 · feat/assignment-management · base 5831546f. This supersedes the earlier test inventories for the checkpoint. Local review only.

## Evidence and grading policy

| Lab | Real run | Assignment after submission |
|---|---|---|
| LINUX-001 | Linux container, initial failure then 5/5 | Automatic, 100%, Completed |
| LINUX-002 | 7/7 in [004](13-JTT-ASSIGNMENT-004.md) | 100% on second submission with LINUX-001 in 004 |
| NET-002 | Linux container, initial failure then 20/20 | Hybrid, provisional 100%, Submitted |
| TF-001 | Offline local file provider, initial failure then 5/5 | Hybrid, provisional 100%, Submitted |
| DOCKER-001 | No isolated daemon available | Automatic rejected, no launch link, Hybrid pending with 0% |

The final 005 disposable PostgreSQL cluster contained one PASSED attempt with two checks per live sample. Commands ran in the student's authenticated WebSocket terminal. The test read assignment evidence through the API after each verification without inserting grades or progress. The application reads persisted passes on refresh. Students refresh on focus and every 15 seconds in an idle visible tab. Teachers refresh explicitly. Submission freezes the evidence and computes the percentage. A provisional 100% still requires a staff decision. CSV now separates recorded and provisional scores. [Student view](screenshots/005/tracks.png) and [instructor workflow](screenshots/005/instructor.png).

Only LINUX-001 through LINUX-003 are eligible for Automatic. LINUX-003 was not executed live. NET-002 checks selected written answers and capture text. TF-001 checks artifacts and state. Neither was promoted to Automatic. TF-014 remains excluded and TF-024 requires review. Docker requires a dedicated isolated daemon per session. Neither docker:27-dind nor nginx:1.27-alpine was present locally. The QA launcher disables that provider. Provision approved images and an isolated daemon before testing real Docker grading. Never give learners a host socket. No execution evidence for other tracks.

## Reproduction and failures

Use the local prerequisites in [004](13-JTT-ASSIGNMENT-004.md) and the installed jumptotech/lab-terraform:latest image. Start a fresh loopback stack on 45941–45947 with the first command. Run the next two in another terminal, in order. Stop only this stack with Ctrl-C in its launcher.

~~~sh
bash scripts/assignment-management/live-qa.sh --cross-track
node scripts/assignment-management/browser.mjs --cross-track
node scripts/assignment-management/live-browser.mjs --cross-track
~~~

The first harness used an overly long shell line on NET-002. Splitting it fixed the timeout. An incorrect template row offset then produced a legitimate 14/20 rejection. Corrected the harness and repeated on fresh data. No lab or verifier changes. The older running Certification issuer reports a Chrome pattern warning. Its source now uses a compatible username pattern. Keep the existing preview until its owner schedules a restart.

- Browser workflow covered 138 selectable labs across nine tracks, batch membership, multi-lab assignment, scheduling, review, revision, approval, mobile layouts, reload, role isolation, archived history and CSV contents. Manual approval at 90% was synthetic. The three live lab passes above came from the verifier.
- scripts/assignment-management/diagnose.mjs checked the two existing previews, the expected denial of an unlisted learner, and all five Certification tabs after reload. Each preview only serves its own API. Probes of the opposite API returned the expected 404.
- scripts/assignment-management/regression.sh passed 80 targeted API, 351 web and 155 database-mode progress tests. Three host guard tests gated in database mode passed separately. The web build and API, web and progress type checks passed.
- 213 verifier tests passed with the command below. Unit tests use fixtures. The combined 802 excludes browser scenarios and counts the guard tests once. No full platform or production load test.

~~~sh
npm test -w services/verifier -- linux-verifier.test networking-requirements networking-lab-certification docker-labs.test docker-requirements terraform-config-requirements terraform-lab-certification --maxWorkers=1
~~~

## Integration boundaries

- Migration 012_assignments adds assignment_books with a GIN recipient index and assignment_audit. No writes to existing progress tables by the assignment router. Preserve registration in migration inventory, rollback tests and runbooks. Coordinate numbering before merging any competing 012. Never renumber an applied migration.
- GET and POST /api/assignments require PostgreSQL, OIDC, origin enforcement and existing authorization. INSTRUCTOR and ADMIN manage their own books. Students receive only their work. POST checks revisions or work versions under row locks. See [API and storage](01-architecture.md) and [permissions](06-authorization-and-isolation.md).
- Web changes include the assignments hash route, lazy page, role-aware navigation, time conversion, reporting and CSV. Reuse existing React, Express, PostgreSQL, registry, entitlements and progress services. No new package dependency. Local preview links use separate sign-ins. No change to Terraform content, release approval or grading.
- Reconcile app.ts, index.ts, auth policy, shell, router, track links, migration numbering and navigation expectations when integrating other features. Cybersecurity compatibility is architectural only. No Cybersecurity checkout or API was integrated. Keep its routes, draft gates and storage separate. Unregistered learning content cannot be assigned as labs.
- Before release review directory visibility across schools sharing an issuer, capacity of per-instructor JSONB books and row locks, data retention, backup restore, monitoring for dropped progress writes, per-lab evidence policy, isolation and security. Use production-grade identity and sandbox controls. Never deploy local QA scripts, synthetic accounts or development terminal copies.
- Rollback requires stopping writes and preserving post-migration submissions. Snapshot first. Prefer a compatible forward fix. For a previous binary follow the documented [rollback boundary](../runbooks/disaster-recovery.md) with explicit approval for retaining 012 on 011. Otherwise restore a validated pre-migration backup separately and reconcile subsequent writes before switching. Never cross 010 via the newer-schema override. No automatic table drops.
