# Cybersecurity classroom integration • JTT-ASSIGNMENT-006

Assignment base 99c810073c39d7779afd54293e55b72744601aae. Use only isolated synthetic identities.

## Snapshot boundary

The first lab revision 69bf1f95 contained 20 labs. The second committed snapshot fb44870a218f9d09b30d67624773ee87e52ac796 contains 40 and strengthens CYB-007. The latter revision supersedes the first run. The QA launcher copies the assignment API and exports Git objects to private temporary storage. Only that copy receives the Cybersecurity catalog, host allowlist, exact line comparison and verifier fixtures. No checkout, shared application lab definition or original verifier was overwritten. Normal Assignment deployments require the corresponding catalog and service changes before CYB plans become selectable. The UI does not invent catalog entries.

Certification revision 93f62e1a7e7c6c0f94a0ba6c8c72d964f2597028 shares the same migration 011 bytes. Its adapter tracks lesson and exam history under cyber-draft-1. Two isolated adapter contract tests passed. This integration deliberately keeps certification attempts separate from lab evidence. No combined certification UI, grading of exams as labs, publication or approval occurred.

## Evidence and policy

Automatic eligibility applies only to the pinned parsed definitions of CYB-004 and CYB-012. The first verifies the recorded original permissions, identified file and corrected file mode. The second verifies the active policy lines and requires the default deny to be last. It establishes a policy-file exercise, not actual packet filtering. Neither objective proves operator skill or establishes independent educational approval.

The existing authenticated Check route records progress first. Only a newly completed server attempt with all expected checks passing can create a versioned proof. Migration 013_assignment_evidence adds one row per attempt with a foreign key, timestamp and digest. The insert requires a persisted PASSED cybersecurity attempt with the matching session, lab and positive check count. The primary key prevents duplicate stamps. The allowlist hash covers the parsed definition excluding filesystem location. It does not attest to verifier binaries, seed file bytes or isolation. Re-review these dependencies on upgrade. A changed definition loses automatic eligibility. Without a matching proof, earlier attempts cannot earn automatic CYB credit. A failed evidence write requires a new verified attempt. Monitor these errors. No old progress is backfilled.

Only authorized instructors can publish. Review-only labs reject Automatic. Hybrid uses the proportion of required labs with passes as a provisional score. Instructor mode stores evidence without a provisional grade. Students cannot supply grades. Manual approval is an explicit decision. Group progress is per recipient assignment at publication. Reports show missing passes on the most recent submission per topic and activity grouped by Monday UTC, with distinct submitters, submissions, revisions and instructor approvals. The CSV is a filtered roster with separate recorded and provisional grades. Pending percentages do not affect the average grade.

## Reproduction

Use a fresh disposable stack, existing local dependencies, the cached Linux image and free loopback ports 45961–45967. The lab revision must exist in the shared Git object store. Launch from the assignment repository only.

~~~sh
bash scripts/assignment-management/live-qa.sh --cyber
~~~

Run these in separate shells. Replace SNAPSHOT with the printed pinned API directory. The dashboard is http://127.0.0.1:45961/#/assignments and the disposable OIDC names are coach, coach-two, student-one and student-two. The test runs 40 containers sequentially and waits for verification budgets to reset. Run against a fresh database.

~~~sh
node scripts/assignment-management/live-browser.mjs --cyber
node --import tsx scripts/assignment-management/check-cyber-evidence.mjs "$SNAPSHOT"
bash scripts/assignment-management/regression.sh
(cd "$SNAPSHOT/services/verifier" && node ../../node_modules/vitest/vitest.mjs run cybersecurity.test linux-verifier.test docker-labs.test docker-requirements --maxWorkers=1)
~~~

For an interrupted pre-submission QA run, use --cyber --resume only after checking the latest synthetic group and session ownership. If the previous run left a session active, explicitly supply its ID as INTERRUPTED_QA_SESSION. The script checks both student and staff progress before continuing. It never creates a pass directly. Use Ctrl-C in the dedicated launcher to stop only its stack. Never share temporary credentials or browser profiles.

## Safety and limits

The workflow runs in sandboxed Chrome with OIDC sessions, browser-authenticated HTTP requests, a WebSocket terminal and PostgreSQL. Negative baselines and incorrect policy order must fail. Worksheet text for the first wave uses scripted fixtures including expected answers. The second wave selects synthetic source records using independent row and report fixtures from the pinned verifier tests. This tests integration and persistence, not independent reasoning. CYB-021–040 use synthetic text on Linux. No live Windows, identity provider directory, cloud or SIEM was exercised. The Kubernetes provider is intentionally unavailable on this stack.

Docker remains blocked. Local image inspection found neither docker:27-dind nor nginx:1.27-alpine. No offline image archive was present in this checkout. The supported launcher needs a dedicated privileged nested daemon and per-session TLS. Have the platform owner provision an approved isolated worker and cached images before live validation. Never expose the host daemon to students.

To roll back, stop writes and take a consistent backup. Follow the migration boundary runbook for 013 to 012. Preserve proof rows and migration history when retaining newer schema under explicit approval. Restore a verified pre-upgrade copy separately if necessary and reconcile new submissions. Do not drop evidence or edit applied migrations. Coordinate any competing migration number before integration.

## JTT-ASSIGNMENT-006 verification record

The instructor view and ten plans can be reopened with `node scripts/assignment-management/review.mjs --cyber` while the 45961 stack runs. The older 45911 and 45931 processes have their own databases and catalogs. Their pages can show unavailable plans as drafts.

- Live results on the 40-lab snapshot include 40 distinct PASSED attempts, each preceded by a rejected baseline. CYB-012 also rejected an incorrect rule order. PostgreSQL shows 81 checks on these 40 successful attempts. The only two assignment_evidence rows are CYB-004 and CYB-012. No database pass was inserted manually.
- Assigned both controls to a two-member group, checked peer isolation, submitted the verified student's work and observed 100% automatic completion. The group result was 1/2. The other 38 were assigned individually under Hybrid. All recorded checks passed and the 100% provisional result remained pending. Instructor feedback reached only the assignee. A new prior-credit assignment recovered both controls. A fresh one recovered neither and rejected submission after its deadline.
- The browser opened all ten catalog-backed template controls and checked the five selected fundamentals labs. The group filter, weekly activity and filtered CSV were checked against the two records. Aggregate topic gaps and UTC week boundaries also have fixture tests.
- Initial 20-lab QA encountered a comma in the worksheet fixture and a rate limit. A selector was changed to use the grading combobox's accessible name. The harness now waits across check windows. In the final 40-lab exercise, the browser page closed after 19 passes. Seven attempts ended without credit, including a session explicitly closed through its owner API on resume. A fresh browser recovered the 19 records and completed the remaining 21. No containers remained for that QA owner. The interruption cause was not established.
- Final automated totals were 133 API, 353 web, 155 progress database, 3 progress host guards run separately, 187 verifier and 2 external certification adapter tests. All 833 passed. Three guards gated in database mode were counted once in unit mode. Web build, three type checks and script syntax passed. The proof-policy spy rejected modified definitions, omitted checks, skipped checks and failed checks. Neither that spy nor the live scenarios are counted in 833.
- The fixture-based suite is targeted. No independent teaching approval, concurrent class load test, live identity directory, live SIEM or real Docker-track session was performed. The draft certification payloads stayed outside this preview.

[Final instructor view](screenshots/006/forty/coach.png) · [Learner view](screenshots/006/forty/learner.png) · [Template catalog](screenshots/006/forty/plans.png)
