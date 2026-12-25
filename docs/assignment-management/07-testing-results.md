# Local verification · 2026-12-24

Final disposable regression run from scripts/assignment-management/regression.sh used a new loopback PostgreSQL database on 45916. Logs were written under /private/tmp/jtt-assign-tests.uLWOMwCd outside the project.

| Scope | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Targeted API | 79 | 0 | 0 |
| Progress with database | 155 | 0 | 3 |
| Progress host guard in unit mode | 3 | 0 | 0 |
| Full web suite | 346 | 0 | 0 |

The three host guard cases are gated in database mode and passed in a separate unit invocation. API includes 9 assignment, 44 certification and 26 authentication/authorization tests. The full unrelated API suite was outside this run. API, web and progress TypeScript checks, web build, shell syntax and git diff --check passed. Both local web roots and API health checks returned HTTP 200.

The first web run had 345 passing tests and one obsolete six-link navigation expectation. The revised assertion checks all seven links in order. The initial metrics port conflict was resolved by isolating metrics on 45915.

The PostgreSQL integration test injects synthetic PASSED rows and controlled entitlement decisions. It tests freshness, prior credit, revoked access, competing submissions, server scoring, private override reasons and audit records. Other tests check scheduling, Chicago DST gaps and folds, deadline equality, extensions, late submissions, revision limits, stale versions, review-only labs, enrollment snapshots and forged scores.

Playwright Chromium used isolated contexts for two staff and two student accounts plus a guest. It exercised batch creation, lab selection, draft isolation, publication, ownership, forged and duplicate requests, review, revision, resubmission, approval, reload recovery, scheduling, early start rejection, archiving and retained grades. The catalog supplied 138 selectable labs across nine tracks. The preview deliberately pauses lab launches. No live sandbox work or independent verification of a student's skills occurred. The 90% shown is synthetic instructor credit.

[Instructor](screenshots/instructor.png) · [Instructor mobile](screenshots/instructor-mobile.png) · [Student](screenshots/student.png) · [Student mobile](screenshots/student-mobile.png)
