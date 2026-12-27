# Documentation map

Which document is the authority for what. When two documents describe the same
thing, the one listed here as the authority wins, and the other should link to it
rather than repeat it. Files beat documents: `package.json`, the `Makefile`,
`docker-compose*.yml`, `.env.example` and `.github/workflows/` are the final word
on commands, services, variables and CI.

Every Markdown file under `docs/` appears on this page exactly once, in one of
three kinds, and `services/observability/test/documentation-contract.test.ts`
fails the build for one that does not:

- **Authorities** — current, maintained, and held to the repository: every
  relative link resolves, and every `npm run` script and `make` target they name
  exists.
- **Design and curriculum specifications** — plans and designs, some describing
  things that are not built. Read them as intent, not as instructions.
- **Records** — dated reports of one audit or pass. They describe the repository
  *at that commit* and are not updated afterwards; their links are still
  checked, their commands are not. Do not follow a record's instructions without
  checking the authority.

---

## Authorities

### Start here

| For | Document |
|---|---|
| what the product is; the long-form reference for providers, catalog, verifier, progress, security and limitations | [../README.md](../README.md) |
| a new engineer: toolchain, install, first change, which scripts are safe | [development/getting-started.md](development/getting-started.md) |
| the services, their boundaries and the request flows | [architecture.md](architecture.md) |
| a new operator, or whoever is on call: the map of operator documents | [runbooks/operator-guide.md](runbooks/operator-guide.md) |

### Development

| Subject | Authority |
|---|---|
| local test commands, what each needs, PASS vs SKIPPED | [development/testing.md](development/testing.md) |
| test tiers, the host-execution guard, run-scoped naming | [../test-support/README.md](../test-support/README.md) |
| CI jobs, what each proves, merge readiness, supply chain | [development/ci-and-release-gates.md](development/ci-and-release-gates.md) |
| the real-browser E2E suite and its stack | [development/browser-e2e-private-beta.md](development/browser-e2e-private-beta.md) |
| adding a lab or a verifier check | [development/contributing-labs.md](development/contributing-labs.md) |

### Architecture and platform

| Subject | Authority |
|---|---|
| compose stacks, the runtime broker, ports, what runs where | [runtime-architecture.md](runtime-architecture.md) |
| `RUNTIME_OWNER_ID`, ownership labels, image-tag policy | [runtime-ownership.md](runtime-ownership.md) |
| sign-in, identity, the production auth gates | [authentication.md](authentication.md) |
| which service may hold which secret | [secret-boundaries.md](secret-boundaries.md) |
| logs, metrics, health, alert design | [observability.md](observability.md) |
| what the beta is measured by: indicators, objectives, operator questions | [beta-slo-indicators.md](beta-slo-indicators.md) |
| Kubernetes NetworkPolicy and its enforcement proof | [kubernetes-network-security.md](kubernetes-network-security.md) |
| PodSecurity admission and the namespace policy | [pod-security.md](pod-security.md) |

### Labs and the student product

| Subject | Authority |
|---|---|
| what a student sees, screen by screen | [student-experience.md](student-experience.md) |
| learning paths, stages, skills, the next-lab rule | [learning-paths.md](learning-paths.md) |
| the verifier's requirement vocabulary | [verifier-requirement-vocabulary.md](verifier-requirement-vocabulary.md) |
| Docker-track verifier contracts | [docker/VERIFIER-CONTRACTS.md](docker/VERIFIER-CONTRACTS.md) |
| DOCKER-009 manual verification procedure | [docker/DOCKER-009-MANUAL-TEST.md](docker/DOCKER-009-MANUAL-TEST.md) |

### Cybersecurity track

| For | Document |
|---|---|
| today's student assignment (existing labs only) | [cybersecurity-expansion/01-first-assignment.md](cybersecurity-expansion/01-first-assignment.md) |
| the matching instructor guide — rubric, answers, do not share with students (relocated, see the linked page) | [cybersecurity-expansion/02-instructor-guide.md](cybersecurity-expansion/02-instructor-guide.md) |

### Production and the private beta

| Subject | Authority |
|---|---|
| a new host: prerequisites, preflight, deployment, smoke, upgrade, rollback | [development/production-host-readiness.md](development/production-host-readiness.md) |
| the private beta on one host, in order: sizing, external setup, secrets, commands, validation, go-live checklist, stop conditions | [runbooks/private-beta-deployment.md](runbooks/private-beta-deployment.md) |
| running the beta day to day; `prod` and the helpers | [runbooks/private-beta-operations.md](runbooks/private-beta-operations.md) |
| adding, removing and protecting student accounts: sign-in, access, sign-out, a stolen session, emergency revoke | [runbooks/identity-and-access.md](runbooks/identity-and-access.md) |
| teaching a class: the classroom view, what to check when a student is stuck, P0–P3, when to escalate | [runbooks/instructor-guide.md](runbooks/instructor-guide.md) |
| the first five-student class, in order: the day before, 30 and 5 minutes before, what students say during class, after class | [runbooks/first-class.md](runbooks/first-class.md) |
| incidents A–U, by what you see | [runbooks/private-beta-incident-response.md](runbooks/private-beta-incident-response.md) |
| what fails, what students see, what recovers by itself: failure domains, journeys, failure matrix, measured RPO/RTO, restart order, retention | [reliability-failure-model.md](reliability-failure-model.md) |
| running an incident: severity, roles, status and class messages, the postmortem template | [runbooks/incident-management.md](runbooks/incident-management.md) |
| the alert runbooks RB-01…RB-21 and their index | [runbooks/README.md](runbooks/README.md) |
| backup and restore of PostgreSQL | [runbooks/postgres-backup-restore.md](runbooks/postgres-backup-restore.md) |
| disaster recovery: host loss, reboot, database or runtime loss, a replacement host | [runbooks/disaster-recovery.md](runbooks/disaster-recovery.md) |
| what a recovery drill must record | [releases/disaster-recovery-drill-evidence-template.md](releases/disaster-recovery-drill-evidence-template.md) |
| certificates and the TLS edge | [runbooks/production-tls.md](runbooks/production-tls.md) |
| the five-student release gate | [runbooks/five-student-beta-validation.md](runbooks/five-student-beta-validation.md) |
| capacity probes: measuring what the host holds | [development/capacity-probes.md](development/capacity-probes.md) |
| diagnostics underneath the runbooks: request tracing, health endpoints | [incident-troubleshooting.md](incident-troubleshooting.md) |
| rehearsed failures | [incident-exercises.md](incident-exercises.md) |
| what remains before each release — five-student beta, paid students, public — with status, evidence and owner per row | [releases/release-checklist.md](releases/release-checklist.md) |
| the private-beta release decision's history: the 2026-09-15 gate and its dated re-validations | [releases/private-beta-release-gate.md](releases/private-beta-release-gate.md) |
| what a deployment must record | [releases/production-host-evidence-template.md](releases/production-host-evidence-template.md) |
| who may use labs: entitlements, plans, trials, the `ops access` commands | [commercial-access.md](commercial-access.md) |
| billing: the provider boundary, verified webhooks, the subscription lifecycle (test mode only) | [billing.md](billing.md) |

The alert runbooks, one per alert family:
[RB-01](runbooks/RB-01-service-down.md) ·
[RB-02](runbooks/RB-02-database.md) ·
[RB-03](runbooks/RB-03-lab-start-failures.md) ·
[RB-04](runbooks/RB-04-capacity.md) ·
[RB-05](runbooks/RB-05-cleanup-and-leaks.md) ·
[RB-06](runbooks/RB-06-sandboxd.md) ·
[RB-07](runbooks/RB-07-no-labs-loaded.md) ·
[RB-08](runbooks/RB-08-security-events.md) ·
[RB-09](runbooks/RB-09-provider-unavailable.md) ·
[RB-10](runbooks/RB-10-provisioning-slow.md) ·
[RB-11](runbooks/RB-11-api-errors-and-latency.md) ·
[RB-12](runbooks/RB-12-terminal.md) ·
[RB-13](runbooks/RB-13-verification.md) ·
[RB-14](runbooks/RB-14-auth.md) ·
[RB-15](runbooks/RB-15-tls-edge.md) ·
[RB-16](runbooks/RB-16-backups.md) ·
[RB-17](runbooks/RB-17-session-lifecycle.md) ·
[RB-18](runbooks/RB-18-network-isolation.md) ·
[RB-19](runbooks/RB-19-host-pressure.md) ·
[RB-20](runbooks/RB-20-watchdog.md) ·
[RB-21](runbooks/RB-21-launches-paused.md).

---

## Design and curriculum specifications

Not instructions. The AWS track that ships is **simulated** (no credentials, no
AWS API); the documents below describing a real-AWS provider, its configuration
variables (`AWS_TRACK_ENABLED`, `AWS_ORG_LAB_ACCESS_ROLE_ARN`, …) and its
account pool describe a design that is not implemented — nothing reads those
variables.

| Document | What it is |
|---|---|
| [aws-track-architecture.md](aws-track-architecture.md) | design of a real-AWS provider |
| [aws-production-security-spec.md](aws-production-security-spec.md) | security specification for that design, and the 35-lab curriculum |
| [aws-verification-architecture.md](aws-verification-architecture.md) | design of AWS verification |
| [aws-mvp-curriculum.md](aws-mvp-curriculum.md) | AWS curriculum plan |
| [aws-curriculum-source-verification.md](aws-curriculum-source-verification.md) | official-source review of that plan |
| [docker/CURRICULUM-PLAN.md](docker/CURRICULUM-PLAN.md) | Docker-track rebuild plan ("nothing in this document is implemented") |
| [docker/CERTIFICATION-AUDIT.md](docker/CERTIFICATION-AUDIT.md) | Docker-track certification-metadata audit |
| [cybersecurity-expansion/05-cybersecurity-architecture.md](cybersecurity-expansion/05-cybersecurity-architecture.md) | Cybersecurity track architecture: how it reuses the existing platform, and the flagship-path placement decision |
| [cybersecurity-expansion/08-60-labs-roadmap.md](cybersecurity-expansion/08-60-labs-roadmap.md) | roadmap for the remaining 40 Cybersecurity labs (CYB-021–060), by blocker |

---

### Terraform Associate 004 study material

- [01-iac.md](terraform-expansion/associate-004/01-iac.md)
- [02-cli.md](terraform-expansion/associate-004/02-cli.md)
- [03-modules.md](terraform-expansion/associate-004/03-modules.md)
- [04-state.md](terraform-expansion/associate-004/04-state.md)
- [05-hcp.md](terraform-expansion/associate-004/05-hcp.md)
- [README.md](terraform-expansion/associate-004/README.md)

## Records

Dated; not maintained after their pass. Newest first within each group.

| Record | Date |
|---|---|
| [cybersecurity-expansion/03-existing-platform-audit.md](cybersecurity-expansion/03-existing-platform-audit.md) | 2026-12-24 |
| [cybersecurity-expansion/04-existing-labs-reuse-matrix.md](cybersecurity-expansion/04-existing-labs-reuse-matrix.md) | 2026-12-24 |
| [cybersecurity-expansion/06-first-20-labs-report.md](cybersecurity-expansion/06-first-20-labs-report.md) | 2026-12-24 |
| [cybersecurity-expansion/07-certification-coverage.md](cybersecurity-expansion/07-certification-coverage.md) | 2026-12-24 |
| [cybersecurity-expansion/09-verification-coverage.md](cybersecurity-expansion/09-verification-coverage.md) | 2026-12-24 |
| [cybersecurity-expansion/10-test-results.md](cybersecurity-expansion/10-test-results.md) | 2026-12-24 |
| [cybersecurity-expansion/11-release-readiness.md](cybersecurity-expansion/11-release-readiness.md) | 2026-12-24 |
| [cybersecurity-expansion/12-executive-summary-ru.md](cybersecurity-expansion/12-executive-summary-ru.md) | 2026-12-24 |
| [cybersecurity-expansion/13-live-audit.md](cybersecurity-expansion/13-live-audit.md) | 2026-12-24 |
| [cybersecurity-expansion/14-curriculum.md](cybersecurity-expansion/14-curriculum.md) | 2026-12-24 |
| [cybersecurity-expansion/15-validation.md](cybersecurity-expansion/15-validation.md) | 2026-12-24 |
| [cybersecurity-expansion/16-executive-summary-ru.md](cybersecurity-expansion/16-executive-summary-ru.md) | 2026-12-24 |
| [cybersecurity-expansion/17-browser-checkpoint.md](cybersecurity-expansion/17-browser-checkpoint.md) | 2026-12-24 |
| [cybersecurity-expansion/18-curriculum-matrix.md](cybersecurity-expansion/18-curriculum-matrix.md) | 2026-12-24 |
| [cybersecurity-expansion/19-student-roadmap.md](cybersecurity-expansion/19-student-roadmap.md) | 2026-12-24 |
| [cybersecurity-expansion/20-instructor-guide.md](cybersecurity-expansion/20-instructor-guide.md) | 2026-12-24 |
| [cybersecurity-expansion/21-shift-rubric.md](cybersecurity-expansion/21-shift-rubric.md) | 2026-12-24 |
| [cybersecurity-expansion/22-interview-readiness.md](cybersecurity-expansion/22-interview-readiness.md) | 2026-12-24 |
| [cybersecurity-expansion/23-certification-coverage.md](cybersecurity-expansion/23-certification-coverage.md) | 2026-12-24 |
| [cybersecurity-expansion/24-validation-coverage.md](cybersecurity-expansion/24-validation-coverage.md) | 2026-12-24 |
| [cybersecurity-expansion/25-release-readiness.md](cybersecurity-expansion/25-release-readiness.md) | 2026-12-24 |
| [cybersecurity-expansion/26-instructor-debrief.md](cybersecurity-expansion/26-instructor-debrief.md) | 2026-12-24 |
| [cybersecurity-expansion/27-remediation-results.md](cybersecurity-expansion/27-remediation-results.md) | 2026-12-24 |
| [cybersecurity-expansion/28-engineering-checkpoint.md](cybersecurity-expansion/28-engineering-checkpoint.md) | 2026-12-24 |
| [cybersecurity-expansion/29-security-plus-domain-mapping-2026-12.md](cybersecurity-expansion/29-security-plus-domain-mapping-2026-12.md) | 2026-12-24 |
| [cybersecurity-expansion/30-instructor-rubric-consistency.md](cybersecurity-expansion/30-instructor-rubric-consistency.md) | 2026-12-24 |
| [cybersecurity-expansion/31-beginner-pilot-curriculum.md](cybersecurity-expansion/31-beginner-pilot-curriculum.md) | 2026-12-24 |
| [cybersecurity-expansion/32-restricted-access-inventory.md](cybersecurity-expansion/32-restricted-access-inventory.md) | 2026-12-24 |
| [cybersecurity-expansion/33-remediation-summary-ru.md](cybersecurity-expansion/33-remediation-summary-ru.md) | 2026-12-24 |
| [cyber-grading/README.md](cyber-grading/README.md) | 2026-12-24 |
| [cyber-grading/matrix.md](cyber-grading/matrix.md) | 2026-12-24 |
| [cyber-integration/README.md](cyber-integration/README.md) | 2026-12-24 |
| [cyber-integration/002-pilot.md](cyber-integration/002-pilot.md) | 2026-12-24 |
| [cyber-integration/002-release-validation.md](cyber-integration/002-release-validation.md) | 2026-12-24 |
| [cybersecurity-expansion/grading-coverage.csv](cybersecurity-expansion/grading-coverage.csv) | 2026-12-24 |
| [cybersecurity-expansion/assignment-inventory.json](cybersecurity-expansion/assignment-inventory.json) | 2026-12-24 |
| [cybersecurity-expansion/audit/README.md](cybersecurity-expansion/audit/README.md) | 2026-12-24 |
| [releases/overnight-final-validation-2026-09-29.md](releases/overnight-final-validation-2026-09-29.md) | 2026-09-29 |
| [releases/final-launch-readiness-2026-09-28.md](releases/final-launch-readiness-2026-09-28.md) | 2026-09-28 |
| [releases/observability-incident-audit-2026-09-28.md](releases/observability-incident-audit-2026-09-28.md) | 2026-09-28 |
| [releases/student-experience-audit-2026-09-28.md](releases/student-experience-audit-2026-09-28.md) | 2026-09-28 |
| [releases/auth-identity-audit-2026-09-28.md](releases/auth-identity-audit-2026-09-28.md) | 2026-09-28 |
| [releases/lab-certification-2026-09-27.md](releases/lab-certification-2026-09-27.md) | 2026-09-27 |
| [security/redteam-wave2-2026-09-27.md](security/redteam-wave2-2026-09-27.md) | 2026-09-27 |
| [security/redteam-audit-2026-09-27.md](security/redteam-audit-2026-09-27.md) | 2026-09-27 |
| [releases/performance-capacity-certification-2026-09-27.md](releases/performance-capacity-certification-2026-09-27.md) | 2026-09-27 |
| [releases/reliability-dr-audit-2026-09-28.md](releases/reliability-dr-audit-2026-09-28.md) | 2026-09-28 |
| [releases/dr-certification-2026-09-28.md](releases/dr-certification-2026-09-28.md) | 2026-09-28 |
| [releases/launch-readiness-20h-report.md](releases/launch-readiness-20h-report.md) | 2026-09-27 |
| [releases/app-security-multi-tenant-audit.md](releases/app-security-multi-tenant-audit.md) | 2026-09-27 |
| [releases/overnight-disaster-recovery-audit.md](releases/overnight-disaster-recovery-audit.md) | 2026-09-21/22 |
| [releases/overnight-cicd-supply-chain-report.md](releases/overnight-cicd-supply-chain-report.md) | 2026-09-21 |
| [releases/overnight-code-health-audit.md](releases/overnight-code-health-audit.md) | 2026-09-26 |
| [releases/overnight-private-beta-certification.md](releases/overnight-private-beta-certification.md) | 2026-09-22 |
| [releases/overnight-commercial-readiness.md](releases/overnight-commercial-readiness.md) | 2026-09-21/22 |
| [releases/overnight-lab-certification-report.md](releases/overnight-lab-certification-report.md) | 2026-09-21 |
| [releases/overnight-devex-documentation-audit.md](releases/overnight-devex-documentation-audit.md) | 2026-09-21 |
| [releases/overnight-scale-resilience-report.md](releases/overnight-scale-resilience-report.md) | 2026-09-21 |
| [releases/overnight-final-hardening-report.md](releases/overnight-final-hardening-report.md) | 2026-09-20/21 |
| [releases/overnight-production-operations-report.md](releases/overnight-production-operations-report.md) | 2026-09-20/21 |
| [development/deployment-readiness-2026-09-19.md](development/deployment-readiness-2026-09-19.md) | 2026-09-19 |
| [development/lab-quality-pass-2026-09-19.md](development/lab-quality-pass-2026-09-19.md) | 2026-09-19 |
| [development/reliability-overnight-2026-09-19.md](development/reliability-overnight-2026-09-19.md) | 2026-09-19 |
| [development/security-redteam-2026-09-19.md](development/security-redteam-2026-09-19.md) | 2026-09-19 |
| [development/beta-operations-2026-09-18.md](development/beta-operations-2026-09-18.md) | 2026-09-18 |
| [development/lab-quality-pass-2026-09-18.md](development/lab-quality-pass-2026-09-18.md) | 2026-09-18 |
| [development/private-beta-launch-readiness-2026-09-17.md](development/private-beta-launch-readiness-2026-09-17.md) | 2026-09-17 |
| [development/private-beta-readiness-2026-09-17.md](development/private-beta-readiness-2026-09-17.md) | 2026-09-17 |
| [development/private-beta-overnight-report.md](development/private-beta-overnight-report.md) | 2026-09-16 |
| [development/catalog-quality-audit.md](development/catalog-quality-audit.md) | 2026-09-16 |
| [development/private-beta-security-audit.md](development/private-beta-security-audit.md) | 2026-09-16 |

`releases/private-beta-release-gate.md` is both: its conditions are
authoritative, and its later numbered sections are dated records of each
re-validation. The current verdict for each release is
`releases/release-checklist.md`.

### Terraform curriculum expansion

- [PROGRESS-007.md](terraform-expansion/PROGRESS-007.md)
- [PROGRESS-006.md](terraform-expansion/PROGRESS-006.md)
- [OVERNIGHT-STATUS.md](terraform-expansion/OVERNIGHT-STATUS.md)
- [MORNING-REPORT.md](terraform-expansion/MORNING-REPORT.md)
- [59-executive-summary-ru.md](terraform-expansion/59-executive-summary-ru.md)
- [58-release-readiness.md](terraform-expansion/58-release-readiness.md)
- [57-integration-compatibility.md](terraform-expansion/57-integration-compatibility.md)
- [56-student-workflow.md](terraform-expansion/56-student-workflow.md)
- [55-tf014-image.md](terraform-expansion/55-tf014-image.md)
- [54-executive-summary-ru.md](terraform-expansion/54-executive-summary-ru.md)
- [53-release-readiness.md](terraform-expansion/53-release-readiness.md)
- [52-integration-handoff.md](terraform-expansion/52-integration-handoff.md)
- [51-final-regression-results.md](terraform-expansion/51-final-regression-results.md)
- [50-certification-coverage-final.md](terraform-expansion/50-certification-coverage-final.md)
- [49-final-engineering-audit.md](terraform-expansion/49-final-engineering-audit.md)
- [48-executive-summary-ru.md](terraform-expansion/48-executive-summary-ru.md)
- [47-production-readiness.md](terraform-expansion/47-production-readiness.md)
- [46-interview-readiness.md](terraform-expansion/46-interview-readiness.md)
- [45-final-regression-report.md](terraform-expansion/45-final-regression-report.md)
- [44-complete-50-labs-matrix.md](terraform-expansion/44-complete-50-labs-matrix.md)
- [43-final-five-labs.md](terraform-expansion/43-final-five-labs.md)
- [42-control-center-summary-ru.md](terraform-expansion/42-control-center-summary-ru.md)
- [41-tf009-regression-investigation.md](terraform-expansion/41-tf009-regression-investigation.md)
- [40-updated-release-readiness.md](terraform-expansion/40-updated-release-readiness.md)
- [39-incident-integration-tests.md](terraform-expansion/39-incident-integration-tests.md)
- [38-incident-interview-questions.md](terraform-expansion/38-incident-interview-questions.md)
- [37-incident-instructor-guide.md](terraform-expansion/37-incident-instructor-guide.md)
- [36-production-incident-labs.md](terraform-expansion/36-production-incident-labs.md)
- [35-core-release-readiness.md](terraform-expansion/35-core-release-readiness.md)
- [34-regression-results.md](terraform-expansion/34-regression-results.md)
- [33-student-workflow-testing.md](terraform-expansion/33-student-workflow-testing.md)
- [32-grading-improvements.md](terraform-expansion/32-grading-improvements.md)
- [31-full-integration-audit.md](terraform-expansion/31-full-integration-audit.md)
- [30-release-readiness.md](terraform-expansion/30-release-readiness.md)
- [29-end-to-end-validation.md](terraform-expansion/29-end-to-end-validation.md)
- [28-certification-objective-coverage.md](terraform-expansion/28-certification-objective-coverage.md)
- [27-grading-integrity-review.md](terraform-expansion/27-grading-integrity-review.md)
- [26-core-quality-audit.md](terraform-expansion/26-core-quality-audit.md)
- [25-updated-50-lab-roadmap.md](terraform-expansion/25-updated-50-lab-roadmap.md)
- [24-task005-test-report.md](terraform-expansion/24-task005-test-report.md)
- [23-certification-coverage-matrix.md](terraform-expansion/23-certification-coverage-matrix.md)
- [22-advanced-labs-design.md](terraform-expansion/22-advanced-labs-design.md)
- [21-core-curriculum-completion.md](terraform-expansion/21-core-curriculum-completion.md)
- [20-updated-curriculum-progress.md](terraform-expansion/20-updated-curriculum-progress.md)
- [19-task004-test-report.md](terraform-expansion/19-task004-test-report.md)
- [18-task004-verification-coverage.md](terraform-expansion/18-task004-verification-coverage.md)
- [17-task004-lab-designs.md](terraform-expansion/17-task004-lab-designs.md)
- [16-task004-capability-audit.md](terraform-expansion/16-task004-capability-audit.md)
- [15-updated-curriculum-progress.md](terraform-expansion/15-updated-curriculum-progress.md)
- [14-three-labs-test-report.md](terraform-expansion/14-three-labs-test-report.md)
- [13-tf010-troubleshooting-lab.md](terraform-expansion/13-tf010-troubleshooting-lab.md)
- [12-tf008-lifecycle-lab.md](terraform-expansion/12-tf008-lifecycle-lab.md)
- [11-tf007-modules-lab.md](terraform-expansion/11-tf007-modules-lab.md)
- [10-verifier-test-report.md](terraform-expansion/10-verifier-test-report.md)
- [09-certification-inventory.md](terraform-expansion/09-certification-inventory.md)
- [08-lifecycle-validation.md](terraform-expansion/08-lifecycle-validation.md)
- [07-module-state-support.md](terraform-expansion/07-module-state-support.md)
- [06-verifier-upgrade.md](terraform-expansion/06-verifier-upgrade.md)
- [05-recovery-test-report.md](terraform-expansion/05-recovery-test-report.md)
- [04-terraform-35-labs-roadmap.md](terraform-expansion/04-terraform-35-labs-roadmap.md)
- [03-gap-analysis.md](terraform-expansion/03-gap-analysis.md)
- [02-historical-branch-analysis.md](terraform-expansion/02-historical-branch-analysis.md)
- [01-current-state-audit.md](terraform-expansion/01-current-state-audit.md)
