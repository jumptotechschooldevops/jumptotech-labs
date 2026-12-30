# Curriculum through CYB-040

The analyst path has two foundation stages followed by eight five-lab security modules. The DevOps path retains CYB-001 as core and the other 39 as optional. The catalog has 157 labs across all tracks.

| Range | Topic | Minutes | Practical work |
|---|---|---|---|
| CYB-001–CYB-005 | security-fundamentals | 130 | Risk, CIA impact, login evidence, permissions and account review |
| CYB-006–CYB-010 | linux-security | 165 | Log analysis, SSH review, process containment and staged policy review |
| CYB-011–CYB-015 | network-security | 155 | Traffic, firewall rules, DNS, segmentation and triage |
| CYB-016–CYB-020 | soc-operations | 170 | Alert ranking, correlation, email quarantine, chronology and shift response |
| CYB-021–CYB-025 | windows-security | 100 | Windows event interpretation, ACL reasoning, patch and audit controls |
| CYB-026–CYB-030 | directory-access | 125 | Simulated Active Directory membership, approvals, stale identities, roles and MFA |
| CYB-031–CYB-035 | siem-analysis | 150 | Ingestion, three KQL interpretation labs and clock normalization |
| CYB-036–CYB-040 | incident-response | 175 | Maintenance exceptions, incident scope, custody, containment and recovery |

## Certification practice

These are topic mappings for instruction. They carry no exam weights or endorsement. The exercise objective in each row defines what the learner should be able to do.

- Security+ covers 40 labs.
- ISC2-CC covers 11 labs.
- SC-200 covers 23 labs.

| Lab | Objective | Related certification topics |
|---|---|---|
| CYB-021 | Distinguish an interactive remote session from a network access event | Security+ security-operations |
| CYB-022 | Join a privilege event to the correct logon on one endpoint | Security+ security-operations |
| CYB-023 | Calculate effective access for a simplified Windows folder ACL | Security+ security-operations |
| CYB-024 | Reconcile an exposure report against installed builds | Security+ security-operations |
| CYB-025 | Compare a Windows audit policy export with a control baseline | Security+ security-operations |
| CYB-026 | Trace inherited access through a directory group graph | Security+ security-operations |
| CYB-027 | Reconcile a privileged group addition with change approvals | Security+ security-operations |
| CYB-028 | Apply a stale identity control with documented exemptions | Security+ security-operations |
| CYB-029 | Choose a role that satisfies a work order without surplus permissions | Security+ security-operations |
| CYB-030 | Evaluate a simplified MFA rule and its exception register | Security+ security-operations |
| CYB-031 | Separate forwarding delay from missing records | Security+ security-operations / SC-200 security-operations |
| CYB-032 | Interpret where and project against a small sign-in export | Security+ security-operations / SC-200 threat-detection |
| CYB-033 | Compute an alert threshold after grouping by user | Security+ security-operations / SC-200 threat-detection |
| CYB-034 | Distinguish matching pairs from distinct endpoints | Security+ security-operations / SC-200 threat-detection |
| CYB-035 | Connect VPN, endpoint and application activity across clock offsets | Security+ security-operations / SC-200 threat-detection |
| CYB-036 | Validate alert scope against an approved maintenance window | Security+ security-operations / SC-200 threat-detection |
| CYB-037 | Separate confirmed impact from blocked activity | Security+ security-operations / SC-200 threat-detection |
| CYB-038 | Identify the first break in a custody trail | Security+ security-operations / SC-200 security-operations |
| CYB-039 | Choose a reversible response under a service continuity constraint | Security+ security-operations / SC-200 security-operations |
| CYB-040 | Build a recovery decision from patch, telemetry and approval records | Security+ security-operations / SC-200 security-operations |

## Roadmap decisions

The 60-lab proposal gave topic estimates without a fixed ID list. This wave prioritizes the requested Windows and identity work with textual simulations under group D. It also uses group A monitoring, correlation, patch, compliance and interview tasks and group E query interpretation. Group B ordering is implemented for line policies. Live directory administration and query execution remain outside the Linux provider.

Reserve 041–060 for deeper vulnerability and compliance work, structured logs, isolated network enforcement and mixed capstones. Reconcile provider support before scheduling live exercises.
