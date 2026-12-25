# Architecture

The existing Labs shell resolves #/assignments in apps/web/src/lib/router.ts. App.tsx lazy loads pages/Assignments.tsx. The page uses the shared request wrapper, cookie session and catalog lab URLs. It starts no runtime itself. The API mounts apps/api/src/assignments.ts for OIDC deployments with a PostgreSQL progress database.

GET /api/assignments returns a private snapshot with staff, students, groups, tasks, labs, revision and server time. POST to the same endpoint takes a JSON action and returns the refreshed snapshot. Staff structure actions are group, archiveGroup, save, publish and archive. They require the current book revision. Individual actions use assignment id and work version. Staff supply the opaque student key. Students can only start and submit for themselves. A stale write returns 400. Refresh and reconcile before editing again.

Migration 012 adds assignment_books (owner, JSONB book, GIN-indexed recipient keys) and assignment_audit (actor, database timestamp, command metadata). Ordered row locks and version checks serialize writes and commit the audit entry with the mutation. Assignment history stores submission notes, recorded checks, grades, feedback and private override reasons. Existing progress tables are read only from this feature.

## Rollback

Back up and rehearse restoration on a disposable database first. Stop assignment writes before rollback. Migration 012 is additive. Retain both tables and the migration ledger. A previous binary on 011 requires explicit newer-schema approval following the disaster recovery runbook. Never cross the 010 boundary this way. Restoring the old backup instead would lose subsequent writes. No destructive down migration is supplied.
