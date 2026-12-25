# Cybersecurity curriculum matrix

All 60 labs use isolated Linux sandboxes. Durations total 1835 minutes. Module numbers follow the [student roadmap](19-student-roadmap.md). See the [machine-readable inventory](assignment-inventory.json) for exact paths, certification domains and grading flags.

| ID | Module | Lab | Level | Min | Prerequisites | Checks | Classification |
|---|---|---|---|---:|---|---:|---|
| CYB-001 | 1 | [Identify Security Risks](../../labs/cybersecurity/cyb-001-identify-security-risks/lab.yaml) | beginner | 25 | LINUX-002 | 15 | HYBRID |
| CYB-002 | 1 | [CIA Triad Investigation](../../labs/cybersecurity/cyb-002-cia-triad-investigation/lab.yaml) | beginner | 20 | CYB-001 | 3 | HYBRID |
| CYB-003 | 1 | [Suspicious Login Event Analysis](../../labs/cybersecurity/cyb-003-suspicious-login-event-analysis/lab.yaml) | beginner | 30 | CYB-002, LINUX-007 | 5 | HYBRID |
| CYB-004 | 1 | [File Permission Investigation](../../labs/cybersecurity/cyb-004-file-permission-investigation/lab.yaml) | beginner | 25 | CYB-001 | 6 | HYBRID |
| CYB-005 | 1 | [Unauthorized Account Change Review](../../labs/cybersecurity/cyb-005-unauthorized-account-change-review/lab.yaml) | beginner | 30 | LINUX-003, CYB-001 | 3 | INSTRUCTOR_REVIEW_REQUIRED |
| CYB-006 | 2 | [Linux Authentication Log Analysis](../../labs/cybersecurity/cyb-006-linux-authentication-log-analysis/lab.yaml) | intermediate | 35 | CYB-003 | 5 | HYBRID |
| CYB-007 | 2 | [Secure SSH Configuration Review](../../labs/cybersecurity/cyb-007-secure-ssh-configuration-review/lab.yaml) | intermediate | 30 | CYB-005 | 1 | FULLY_AUTOMATED |
| CYB-008 | 2 | [Unexpected Process Investigation](../../labs/cybersecurity/cyb-008-unexpected-process-investigation/lab.yaml) | intermediate | 25 | LINUX-004 | 2 | HYBRID |
| CYB-009 | 2 | [Excessive Privilege Review](../../labs/cybersecurity/cyb-009-excessive-privilege-review/lab.yaml) | intermediate | 30 | CYB-007 | 2 | HYBRID |
| CYB-010 | 2 | [Linux SOC Incident Investigation](../../labs/cybersecurity/cyb-010-linux-soc-incident-investigation/lab.yaml) | advanced | 45 | CYB-006, CYB-008, CYB-009 | 7 | HYBRID |
| CYB-011 | 3 | [Network Traffic Classification](../../labs/cybersecurity/cyb-011-network-traffic-classification/lab.yaml) | beginner | 25 | CYB-002 | 3 | HYBRID |
| CYB-012 | 3 | [Firewall Policy Review](../../labs/cybersecurity/cyb-012-firewall-policy-review/lab.yaml) | intermediate | 30 | CYB-011 | 1 | FULLY_AUTOMATED |
| CYB-013 | 3 | [DNS Log Investigation](../../labs/cybersecurity/cyb-013-dns-log-investigation/lab.yaml) | intermediate | 30 | CYB-011 | 4 | HYBRID |
| CYB-014 | 3 | [Network Segmentation Analysis](../../labs/cybersecurity/cyb-014-network-segmentation-analysis/lab.yaml) | intermediate | 30 | CYB-012 | 3 | HYBRID |
| CYB-015 | 3 | [Network Security Incident Triage](../../labs/cybersecurity/cyb-015-network-security-incident-triage/lab.yaml) | advanced | 40 | CYB-012, CYB-013 | 5 | HYBRID |
| CYB-016 | 4 | [Security Alert Prioritization](../../labs/cybersecurity/cyb-016-security-alert-prioritization/lab.yaml) | intermediate | 25 | CYB-010, CYB-015 | 3 | HYBRID |
| CYB-017 | 4 | [Failed Authentication Correlation](../../labs/cybersecurity/cyb-017-failed-authentication-correlation/lab.yaml) | intermediate | 30 | CYB-006 | 5 | HYBRID |
| CYB-018 | 4 | [Phishing Email Investigation](../../labs/cybersecurity/cyb-018-phishing-email-investigation/lab.yaml) | intermediate | 30 | CYB-016 | 5 | HYBRID |
| CYB-019 | 4 | [Incident Timeline Reconstruction](../../labs/cybersecurity/cyb-019-incident-timeline-reconstruction/lab.yaml) | advanced | 35 | CYB-017 | 8 | HYBRID |
| CYB-020 | 4 | [SOC Analyst First Shift Challenge](../../labs/cybersecurity/cyb-020-soc-analyst-first-shift-challenge/lab.yaml) | advanced | 50 | CYB-016, CYB-018, CYB-019 | 5 | HYBRID |
| CYB-021 | 5 | [Remote logon review](../../labs/cybersecurity/cyb-021-remote-logon-review/lab.yaml) | intermediate | 20 | CYB-020 | 8 | HYBRID |
| CYB-022 | 5 | [Privileged session correlation](../../labs/cybersecurity/cyb-022-privileged-session-correlation/lab.yaml) | intermediate | 20 | CYB-021 | 7 | HYBRID |
| CYB-023 | 5 | [Folder permission audit](../../labs/cybersecurity/cyb-023-folder-permission-audit/lab.yaml) | intermediate | 20 | CYB-022 | 7 | HYBRID |
| CYB-024 | 5 | [Patch verification](../../labs/cybersecurity/cyb-024-patch-verification/lab.yaml) | intermediate | 20 | CYB-023 | 7 | HYBRID |
| CYB-025 | 5 | [Audit coverage gap](../../labs/cybersecurity/cyb-025-audit-coverage-gap/lab.yaml) | intermediate | 20 | CYB-024 | 7 | HYBRID |
| CYB-026 | 6 | [Nested group access](../../labs/cybersecurity/cyb-026-nested-group-access/lab.yaml) | intermediate | 25 | CYB-025 | 7 | HYBRID |
| CYB-027 | 6 | [Directory change authorization](../../labs/cybersecurity/cyb-027-directory-change-authorization/lab.yaml) | intermediate | 25 | CYB-026 | 7 | HYBRID |
| CYB-028 | 6 | [Dormant directory accounts](../../labs/cybersecurity/cyb-028-dormant-directory-accounts/lab.yaml) | intermediate | 25 | CYB-027 | 7 | HYBRID |
| CYB-029 | 6 | [Least privilege role selection](../../labs/cybersecurity/cyb-029-least-privilege-role-selection/lab.yaml) | intermediate | 25 | CYB-028 | 7 | HYBRID |
| CYB-030 | 6 | [Conditional access exceptions](../../labs/cybersecurity/cyb-030-conditional-access-exceptions/lab.yaml) | intermediate | 25 | CYB-029 | 7 | HYBRID |
| CYB-031 | 7 | [SIEM ingestion health](../../labs/cybersecurity/cyb-031-siem-ingestion-health/lab.yaml) | intermediate | 30 | CYB-030 | 7 | HYBRID |
| CYB-032 | 7 | [KQL event filtering](../../labs/cybersecurity/cyb-032-kql-event-filtering/lab.yaml) | intermediate | 30 | CYB-031 | 7 | HYBRID |
| CYB-033 | 7 | [KQL grouped counts](../../labs/cybersecurity/cyb-033-kql-grouped-counts/lab.yaml) | intermediate | 30 | CYB-032 | 7 | HYBRID |
| CYB-034 | 7 | [KQL join interpretation](../../labs/cybersecurity/cyb-034-kql-join-interpretation/lab.yaml) | intermediate | 30 | CYB-033 | 7 | HYBRID |
| CYB-035 | 7 | [Three source time correlation](../../labs/cybersecurity/cyb-035-three-source-time-correlation/lab.yaml) | intermediate | 30 | CYB-034 | 7 | HYBRID |
| CYB-036 | 8 | [Maintenance false positives](../../labs/cybersecurity/cyb-036-maintenance-false-positives/lab.yaml) | advanced | 35 | CYB-035 | 7 | HYBRID |
| CYB-037 | 8 | [Incident scope and ownership](../../labs/cybersecurity/cyb-037-incident-scope-and-ownership/lab.yaml) | advanced | 35 | CYB-036 | 7 | HYBRID |
| CYB-038 | 8 | [Evidence custody review](../../labs/cybersecurity/cyb-038-evidence-custody-review/lab.yaml) | advanced | 35 | CYB-037 | 7 | HYBRID |
| CYB-039 | 8 | [Containment decision](../../labs/cybersecurity/cyb-039-containment-decision/lab.yaml) | advanced | 35 | CYB-038 | 7 | HYBRID |
| CYB-040 | 8 | [Recovery handoff challenge](../../labs/cybersecurity/cyb-040-recovery-handoff-challenge/lab.yaml) | advanced | 35 | CYB-039 | 10 | HYBRID |
| CYB-041 | 9 | [Identity Access Review](../../labs/cybersecurity/cyb-041-identity-access-review/lab.yaml) | intermediate | 25 | CYB-040 | 7 | HYBRID |
| CYB-042 | 9 | [Excessive Permission Investigation](../../labs/cybersecurity/cyb-042-excessive-permission-investigation/lab.yaml) | intermediate | 25 | CYB-041 | 7 | HYBRID |
| CYB-043 | 9 | [MFA and Identity Security](../../labs/cybersecurity/cyb-043-mfa-and-identity-security/lab.yaml) | intermediate | 25 | CYB-042 | 7 | HYBRID |
| CYB-044 | 9 | [Service Account Governance](../../labs/cybersecurity/cyb-044-service-account-governance/lab.yaml) | intermediate | 25 | CYB-043 | 7 | HYBRID |
| CYB-045 | 9 | [Employee Offboarding Investigation](../../labs/cybersecurity/cyb-045-employee-offboarding-investigation/lab.yaml) | intermediate | 25 | CYB-044 | 7 | HYBRID |
| CYB-046 | 10 | [AWS CloudTrail Log Analysis](../../labs/cybersecurity/cyb-046-aws-cloudtrail-log-analysis/lab.yaml) | intermediate | 30 | CYB-045 | 7 | HYBRID |
| CYB-047 | 10 | [Cloud Storage Exposure Review](../../labs/cybersecurity/cyb-047-cloud-storage-exposure-review/lab.yaml) | intermediate | 30 | CYB-046 | 7 | HYBRID |
| CYB-048 | 10 | [Cloud Security Group Review](../../labs/cybersecurity/cyb-048-cloud-security-group-review/lab.yaml) | intermediate | 30 | CYB-047 | 7 | HYBRID |
| CYB-049 | 10 | [IAM Policy Risk Assessment](../../labs/cybersecurity/cyb-049-iam-policy-risk-assessment/lab.yaml) | intermediate | 30 | CYB-048 | 7 | HYBRID |
| CYB-050 | 10 | [Cloud Security Incident Investigation](../../labs/cybersecurity/cyb-050-cloud-security-incident-investigation/lab.yaml) | advanced | 30 | CYB-049 | 7 | HYBRID |
| CYB-051 | 11 | [Incident Severity Classification](../../labs/cybersecurity/cyb-051-incident-severity-classification/lab.yaml) | advanced | 35 | CYB-050 | 7 | HYBRID |
| CYB-052 | 11 | [Phishing Investigation](../../labs/cybersecurity/cyb-052-phishing-investigation/lab.yaml) | advanced | 35 | CYB-051 | 7 | HYBRID |
| CYB-053 | 11 | [Endpoint Alert Investigation](../../labs/cybersecurity/cyb-053-endpoint-alert-investigation/lab.yaml) | advanced | 35 | CYB-052 | 7 | HYBRID |
| CYB-054 | 11 | [Incident Timeline Reconstruction](../../labs/cybersecurity/cyb-054-incident-timeline-reconstruction/lab.yaml) | advanced | 35 | CYB-053 | 7 | HYBRID |
| CYB-055 | 11 | [Incident Response and Escalation](../../labs/cybersecurity/cyb-055-incident-response-and-escalation/lab.yaml) | advanced | 35 | CYB-054 | 7 | HYBRID |
| CYB-056 | 12 | [SOC Analyst Interview Challenge](../../labs/cybersecurity/cyb-056-soc-analyst-interview-challenge/lab.yaml) | advanced | 40 | CYB-055 | 7 | INSTRUCTOR_REVIEW_REQUIRED |
| CYB-057 | 12 | [SIEM Investigation Challenge](../../labs/cybersecurity/cyb-057-siem-investigation-challenge/lab.yaml) | advanced | 40 | CYB-056 | 7 | INSTRUCTOR_REVIEW_REQUIRED |
| CYB-058 | 12 | [Identity Incident Challenge](../../labs/cybersecurity/cyb-058-identity-incident-challenge/lab.yaml) | advanced | 40 | CYB-057 | 7 | INSTRUCTOR_REVIEW_REQUIRED |
| CYB-059 | 12 | [Cloud Security Interview Challenge](../../labs/cybersecurity/cyb-059-cloud-security-interview-challenge/lab.yaml) | advanced | 40 | CYB-058 | 7 | INSTRUCTOR_REVIEW_REQUIRED |
| CYB-060 | 12 | [Final SOC Analyst Shift Simulation](../../labs/cybersecurity/cyb-060-final-soc-analyst-shift-simulation/lab.yaml) | advanced | 55 | CYB-059 | 19 | INSTRUCTOR_REVIEW_REQUIRED |
