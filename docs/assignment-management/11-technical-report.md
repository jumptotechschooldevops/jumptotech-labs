# JTT-ASSIGNMENT-002 / 002A · local verification

## Incident and repair

Reproduced with a signed-in synthetic student outside the certification allowlist. The session endpoint reported an authenticated STUDENT. Both certification catalog and state returned HTTP 403 PREVIEW_DENIED, including on reload. Both API health checks reported healthy PostgreSQL progress stores. The same certification calls succeeded for student-one. There was no evidence of expiration or database failure. The shared UI also linked to an assignment API absent on the older certification process. Direct probes of the opposite API on each port returned 404.

The frontend now distinguishes denial, unavailable server feature and connectivity errors. Local links and direct hash routes use fixed loopback destinations, with no session data in links. Each server authenticates its own user. The allowlist, OIDC role policy and draft controls are unchanged. Chrome also reported a separate invalid HTML username pattern. The local fixture now expresses the same permitted characters using alternation. The assignment fixture picked it up. The still-running certification fixture retains the harmless browser warning until its next normal restart.

## Implemented and verified

The assignment instance reloaded on 45911 with the same disposable database. Certification stayed up on 45871. Chrome exercised the primary navigation for instructor and learner, Classroom, the assignment tabs and draft editor, and all five certification tabs with reload. The visible review browser uses separate local session cookies for coach on 45911 and student-one on 45871. In an existing unauthorized profile, sign out of the certification instance and sign in with student-one. Refresh alone cannot grant access.

The assignment editor stores an optional flag and a zone in existing JSONB. Existing records default to mandatory and Chicago. Supported zones are Chicago, Denver, Los Angeles, New York and UTC. Ambiguous or missing local times are rejected. Draft edits precede publication. For published work use individual extensions or duplicate for new requirements.

Student progress is pulled on focus and every 15 seconds while visible. A bound server PASSED record with positive check count must fall after publication unless prior credit is enabled. The due instant is inclusive unless late work is enabled. A later repeat cannot erase timely credit. Each lab contributes once per submission. A submission freezes evidence and consumes an attempt. The student still submits explicitly. Only the three designated Linux labs permit automatic grading. Reviewed credit and verifier completion are separate. Optional work closes at its deadline without marking a student overdue.

The roster includes assignment status counts, individual pass percentages, average of per-record lab fractions, lab-level counts and filtered CSV export. Export quotes fields, removes control characters and guards spreadsheet formula prefixes. It omits private feedback and internal identifiers. Synthetic demo assignments use TF-001 through TF-003 and LINUX-001, LINUX-002, NET-002. Catalog validation rejected NET-001 before publication. A short demo deadline and individual extensions produce a real overdue record. The other states include submitted, completed, assigned, in progress and revision requested.

## QA

Final regression run passed 80 targeted API tests, 349 web tests, 155 database-mode progress tests and the three gated progress guard tests in a separate unit run. No failures. API and web TypeScript checks and web build passed. The isolated database test confirmed progress before submission and server grading. The browser workflow exercised publishing, editing, time zone and optional persistence, review, resubmission, approval, isolation, scheduling, CSV download and mobile layouts. See [screenshots](screenshots/002/). Run the commands in 08-local-preview-guide.md and the following from the repository root with local Chrome installed.

- node scripts/assignment-management/diagnose.mjs checks both servers, including expected denials.
- node scripts/assignment-management/demo.mjs seeds the two named assignments in a disposable preview only. Existing titles are preserved.
- node scripts/assignment-management/review.mjs opens the visible test browser. Keep the process running.

## Blocked, missing and untested

Lab launches remain paused. No real sandbox exercise, live verifier round trip or external service was used. Browser examples show instructor credit and actual synthetic app records. Automated evidence tests use isolated database fixtures. Further automatic eligibility, unrestricted edits after publication and push delivery are absent. Production scale, non-Chrome browsers and independent security review remain untested. No release approval.
