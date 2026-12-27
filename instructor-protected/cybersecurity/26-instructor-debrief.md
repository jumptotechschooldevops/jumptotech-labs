# Instructor debrief after submission

Keep this answer key outside student materials. Ask for an independent explanation before sharing worked checks. Review the records or physical state, not just the saved grade.

## CYB-001 — Identify Security Risks

Repair exposure without destroying original evidence.

~~~text
/opt/finance-app/release-notes.txt mode 600
/opt/finance-app/scripts/backup.sh mode 750
/opt/finance-app/config/app.env mode 600
WORLD_WRITABLE_FILE=release-notes.txt
SUID_SCRIPT=backup.sh
EXPOSED_CREDENTIAL_FILE=app.env
~~~

Have the learner justify different modes for scripts and private data. Ask which consumers still need access.

## CYB-002 — CIA Triad Investigation

Classify CIA impact and discuss a mixed incident.

~~~text
INCIDENT_1=availability
INCIDENT_2=confidentiality
INCIDENT_3=integrity
~~~

Ask for the primary affected property for each event, then a secondary consequence.

## CYB-003 — Suspicious Login Event Analysis

Investigate login failures followed by success and explain the confidence limit.

~~~text
SOURCE_IP=203.0.113.77
FAILED_ATTEMPTS=9
OBSERVED_ACCOUNT=mgarcia
FIRST_FAILURE=03:11:07
SUCCESS_TIME=03:19:58
~~~

Challenge the inference of compromise. A successful sign-in alone cannot identify the human or their intent.

## CYB-004 — File Permission Investigation

Compare file permissions with intended service access.

~~~text
/srv/webapp/config/database-credentials.conf mode 640
SENSITIVE_FILE=config/database-credentials.conf
ORIGINAL_MODE=666
~~~

Verify the original exposure and why the group retains read access. Ask about ownership and ACLs.

## CYB-005 — Unauthorized Account Change Review

Review privileged identities and verify password state separately.

~~~text
ROGUE_ACCOUNT=sync-agent
~~~

Observe the password lock with sudo passwd -S and record only lock status. The shell check alone cannot establish full containment.

## CYB-006 — Linux Authentication Log Analysis

Analyze a possible spray pattern and compare benign explanations.

~~~text
SOURCE_IP=198.51.100.200
FAILED_ATTEMPTS=10
ACCOUNTS_TARGETED=5
FIRST_FAILURE=08:20:01
LAST_FAILURE=08:24:14
~~~

Ask for separate counts of attempts and distinct accounts. Have the student describe the chosen interval.

## CYB-007 — Secure SSH Configuration Review

Evaluate global SSH controls in a limited configuration grammar.

~~~text
PermitRootLogin no
PasswordAuthentication no
PermitEmptyPasswords no
X11Forwarding no
~~~

Show how commenting a setting differs from setting it. The final SFTP line is a fixture rule. No daemon reload is assessed.

## CYB-008 — Unexpected Process Investigation

Document and stop a synthetic process.

~~~text
Observed initially, absent at grading: /tmp/.hidden/xmrig
MALICIOUS_PROCESS_PATH=/tmp/.hidden/xmrig
~~~

Ask why absence of one process name is insufficient. Require an observation before termination.

## CYB-009 — Excessive Privilege Review

Restrict a staged grant and independently validate its syntax.

~~~text
webapp ALL=(root) NOPASSWD: /usr/bin/systemctl restart webapp.service
~~~

Review the staged file with visudo and explain why an unrestricted restart grant exceeds the request.

## CYB-010 — Linux SOC Incident Investigation

Preserve approved jobs and keys while removing unauthorized changes.

~~~text
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILongStandingDeployKeyPlaceholder deploy@jumptotech
Observed initially, absent at grading: /opt/audit/jumptotech-backdoor
INITIAL_ACCESS_IP=203.0.113.99
COMPROMISED_ACCOUNT=svc-deploy
LOGIN_TIME=02:17:40
RETAINED_JOB=health-check
~~~

Require preservation of the legitimate deploy key and removal of both simulated persistence artifacts.

## CYB-011 — Network Traffic Classification

Infer likely services from a flow inventory.

~~~text
INSECURE_PROTOCOL_NAME=telnet
INSECURE_PROTOCOL_PORT=23
FLOW_COUNT=4
~~~

Separate protocol identification from the risk of plaintext transport. Ask what a port cannot prove.

## CYB-012 — Firewall Policy Review

Trace permitted and denied traffic through ordered rules.

~~~text
ALLOW tcp 443
ALLOW tcp 5432
ALLOW udp 53
DENY all all
~~~

Ask the learner to trace a permitted and a denied packet by hand using first match.

## CYB-013 — DNS Log Investigation

Compare two periodic query patterns against the approved feed.

~~~text
SUSPICIOUS_DOMAIN=sync-east.example
QUERY_COUNT=12
CLIENT=10.30.4.47
INTERVAL_MIN=5
~~~

Compare frequency and domain context. Request an alternative explanation for periodic lookups.

## CYB-014 — Network Segmentation Analysis

Evaluate allowed paths in both directions.

~~~text
guest.isolated=true
staff.isolated=false
finance.isolated=false
~~~

Review why guest isolation must preserve staff access. Ask how to test reachability in a future live exercise.

## CYB-015 — Network Security Incident Triage

Correlate scan and filter decisions without claiming a completed session.

~~~text
SOURCE_IP=198.51.100.230
ALLOWED_PORT=5432
SEVERITY=P2
RECOMMENDED_ACTION=block_source_ip
ALLOW_TIME=03:22:40
~~~

Require a distinction between a failed probe and a successful connection when defending priority.

## CYB-016 — Security Alert Prioritization

Compare observed impact across candidates.

~~~text
TOP_PRIORITY_ALERT=ALERT-003
REASON=impact
RUNNER_UP=ALERT-005
~~~

Have students explain impact before counting events. Require a reason to defer the runner-up.

## CYB-017 — Failed Authentication Correlation

Correlate failures and evaluate a shared-gateway alternative.

~~~text
SHARED_SOURCE_IP=203.0.113.140
SHARED_ACCOUNT=rpatel
AFFECTED_SYSTEMS=webportal,vpn
WEB_FIRST=13:05:10
VPN_FIRST=13:22:08
~~~

Ask which fields bind the two sources and whether a shared IP alone identifies a user.

## CYB-018 — Phishing Email Investigation

Assess display name and address evidence and preserve the entire message.

~~~text
SENDER_DOMAIN=secure-jtt-verify.example
LINK_DESTINATION_DOMAIN=account-verify.evil-phish.example
Observed initially, absent at grading: /home/student/inbox/reported-email.txt
MAILBOXES=same
~~~

Compare sender and destination text without opening links. Verify quarantine and discuss custody limitations.

## CYB-019 — Incident Timeline Reconstruction

Bind each stage to an observed timestamp and source.

~~~text
STAGE_1=initial_access
STAGE_2=privilege_escalation
STAGE_3=persistence
STAGE_4=exfiltration
EVIDENCE_1=14:02:17@auth-log-excerpt.txt
EVIDENCE_2=14:09:44@process-log-excerpt.txt
EVIDENCE_3=14:21:02@file-integrity-excerpt.txt
EVIDENCE_4=15:47:30@network-transfer-excerpt.txt
~~~

Request the raw timestamp for each stage and ask how clock drift would affect ordering.

## CYB-020 — SOC Analyst First Shift Challenge

Justify priority and evaluate destination-specific outbound policy behavior.

~~~text
Observed initially, absent at grading: /tmp/.svc/collector
DENY tcp 203.0.113.212 443
ALLOW tcp * 443
ALLOW tcp * 22
ALLOW udp * 53
DENY all * *
REAL_ALERT_ID=ALERT-B
MALICIOUS_PROCESS_PATH=/tmp/.svc/collector
BLOCKED_IP=203.0.113.212
~~~

Ask for evidence of process state and review rule position. Do not credit a live network block.

## CYB-021 — Remote logon review

Distinguish an interactive remote session from a network access event

~~~text
Record IDs in source order: W1, W3
USER=mia
HOST=ws4
MINUTES=3
SUCCESS_ID=W3
TRANSFER=R1,R3,7
~~~

Distinguish a network logon from remote interactive success and ask for the paired failure.

## CYB-022 — Privileged session correlation

Join a privilege event to the correct logon on one endpoint

~~~text
Record IDs in source order: P1, P4
USER=nora
HOST=ws1
SESSION=38
TRANSFER=B2,oli
~~~

Require host plus session ID, then ask what happens across a reboot.

## CYB-023 — Folder permission audit

Calculate effective access for a simplified Windows folder ACL

~~~text
Record IDs in source order: A1, A2, A3, A4
RIGHT=read
DENIED=write
GROUP=temps
TRANSFER=edit,M4
~~~

Use the provided simplified deny model. Do not generalize it to every Windows ACL.

## CYB-024 — Patch verification

Reconcile an exposure report against installed builds

~~~text
Record IDs in source order: V1, V3
HOST=portal
GAP=3
COUNT=2
TRANSFER=B,5
~~~

Check the minimum build boundary before discussing exposure priority.

## CYB-025 — Audit coverage gap

Compare a Windows audit policy export with a control baseline

~~~text
Record IDs in source order: C1
HOST=ws7
CONTROL=L
OUTCOME=failure
TRANSFER=F2,reception
~~~

Ask why an absent audit event may be a collection failure.

## CYB-026 — Nested group access

Trace inherited access through a directory group graph

~~~text
Record IDs in source order: G1, G2, G4, G5
FIRST=ops
GRANTOR=owners
EDGES=3
TRANSFER=2,g2
~~~

Trace each membership edge aloud and distinguish the final grant from a membership.

## CYB-027 — Directory change authorization

Reconcile a privileged group addition with change approvals

~~~text
Record IDs in source order: D2
ACTOR=kim
TARGET=leo
GROUP=admins
TRANSFER=D7,expired
~~~

Require target, group and time to agree with authorization.

## CYB-028 — Dormant directory accounts

Apply a stale identity control with documented exemptions

~~~text
Record IDs in source order: U1, U5
OLDEST=neo
DAYS=101
COUNT=2
TRANSFER=l,91
~~~

Check the strict age cutoff and the owner exemption separately.

## CYB-029 — Least privilege role selection

Choose a role that satisfies a work order without surplus permissions

~~~text
Record IDs in source order: R2, R3
ROLE=reviewer
REMOVE=close
RETAIN=2
TRANSFER=Y,2
~~~

Compare retained rights and lost rights. Ask about a second role.

## CYB-030 — Conditional access exceptions

Evaluate a simplified MFA rule and its exception register

~~~text
Record IDs in source order: M2, E8
USER=tom
EXCEPTION=E8
EXPIRES=2026-05-02
TRANSFER=B,A
~~~

Check the exception expiry against the exercise date, not today.

## CYB-031 — SIEM ingestion health

Separate forwarding delay from missing records

~~~text
Record IDs in source order: I1, I2
SOURCE=dns
MISSING=18
DELAYED=auth
TRANSFER=16,late,provisional
~~~

Distinguish delayed but complete delivery from permanent record loss.

## CYB-032 — KQL event filtering

Interpret where and project against a small sign-in export

~~~text
Record IDs in source order: F2, F4
FIRST=sol
LAST=mia
COUNT=2
TRANSFER=pax,tim
~~~

Have the learner mark both window edges and explain projection.

## CYB-033 — KQL grouped counts

Compute an alert threshold after grouping by user

~~~text
Record IDs in source order: K1, K4, K6
USER=ava
HITS=3
GROUPS=1
TRANSFER=2,3
~~~

Count denials before grouping. Ask what a duplicated record would change.

## CYB-034 — KQL join interpretation

Distinguish join pairs from unique users

~~~text
Record IDs in source order: L1, L3, A1
HOST=ws2
PAIRS=2
USERS=1
TRANSFER=3,2
~~~

Draw the matching pairs. Do not let distinct hosts replace the number of joins.

## CYB-035 — Three source time correlation

Connect VPN, endpoint and application activity across clock offsets

~~~text
Record IDs in source order: V1, H1, S1
USER=lia
HOST=fin2
MINUTES=4
TRANSFER=p,2
~~~

Normalize the lease offset before joining IP and host.

## CYB-036 — Maintenance false positives

Validate alert scope against an approved maintenance window

~~~text
Record IDs in source order: B3, B5
HOST_MISMATCH=B3
LATE=B5
COVERED=2
TRANSFER=J1,J2
~~~

Insist on matching host, job and window. Do not suppress every backup.

## CYB-037 — Incident scope and ownership

Separate confirmed impact from blocked activity

~~~text
Record IDs in source order: Q1, Q3, Q4, Q6
FIRST=fin1
TEAM=payments
COUNT=2
TRANSFER=E2,E1
~~~

Ask why a blocked critical event ranks below confirmed impact.

## CYB-038 — Evidence custody review

Identify the first break in a custody trail

~~~text
Record IDs in source order: E2, E4
EXPECTED=li
RECORDED=ana
EVENT=E4
TRANSFER=A,no
~~~

Follow the last recipient across transfers. A digest cannot identify the custodian.

## CYB-039 — Containment decision

Choose a reversible response under a service continuity constraint

~~~text
Record IDs in source order: J1, J2, J3, J5
PLAN=B
DESTINATION=db2
ISOLATE=db1
TRANSFER=stop,service
~~~

Require replica readiness and business approval before the proposed containment.

## CYB-040 — Recovery handoff challenge

Build a recovery decision from patch, telemetry and approval records

~~~text
Record IDs in source order: Z1, Z2, Z3, Z4, Z5, Z6
RELEASE=api2
HOLD=api1
WAIT=5
OWNER=ops
NEXT=recheck
AT=12:05
TRANSFER=app8,app7,9,11:49
~~~

Ask for a release gate, a hold reason and a rollback trigger.

## CYB-041 — Identity Access Review

Reconcile role changes with temporary exceptions

~~~text
Record IDs in source order: H1, E1, T2
USER=nia
GRANT=payroll-read
OVERDUE=5
TRANSFER=retain
~~~

Ask for a revocation ticket with the expiry date and a post-change check. Reject blanket removal of every transferee.

## CYB-042 — Excessive Permission Investigation

Find segregation-of-duties conflicts across two systems

~~~text
Record IDs in source order: A2, B1
USER=sue
REMOVE=expense.approve
KEEP=expense.submit
TRANSFER=z
~~~

Require independent approval, a recorded exception owner and an expiry date.

## CYB-043 — MFA and Identity Security

Link a disputed enrollment to subsequent session use

~~~text
Record IDs in source order: M1, M4, C1
DEVICE=d8
SESSION=s41
MINUTES=4
TRANSFER=8
~~~

Listen for independent identity verification, session revocation and recovery of trusted factors.

## CYB-044 — Service Account Governance

Prioritize an ownerless credential without breaking dependencies

~~~text
Record IDs in source order: S1, J1, J3
IDENTITY=svc-post
JOBS=2
OVERDUE=32
TRANSFER=svc-b
~~~

Require a named owner, dependent job tests, rollback criteria and retirement of old access.

## CYB-045 — Employee Offboarding Investigation

Identify residual access after termination

~~~text
Record IDs in source order: H1, D1, S2, A2
SESSION=r8
EVENT=A2
MINUTES=7
TRANSFER=h,5
~~~

Have the student name session invalidation, token review and evidence of follow-up checks.

## CYB-046 — AWS CloudTrail Log Analysis

Trace a simulated role session to its initiating identity

~~~text
Record IDs in source order: T2, T5
USER=ben
SESSION=ops8
BUCKET=maps
TRANSFER=ray,B4
~~~

Require the initiating identity and an independent approval check. Do not equate a successful change with abuse.

## CYB-047 — Cloud Storage Exposure Review

Evaluate public access controls with access logs

~~~text
Record IDs in source order: B2, R2
BUCKET=delta
BYTES=620
EVENT=R2
TRANSFER=7
~~~

Require policy history and log retention limits. The recorded bytes are a lower bound.

## CYB-048 — Cloud Security Group Review

Evaluate the union of attached network permissions

~~~text
Record IDs in source order: I1, R1, R3
REMOVE=R3
GROUP=g2
KEEP=R1
TRANSFER=Y
~~~

Ask for effective access across all groups and a separate check of actual reachability.

## CYB-049 — IAM Policy Risk Assessment

Determine effective rights under a simplified explicit-deny policy

~~~text
Record IDs in source order: T1, P1, P2, R3
RESOURCE=payroll
RULE=P1
SCOPE=write:staging
TRANSFER=it
~~~

Expect a simulated allow and deny matrix including staging, payroll and archive.

## CYB-050 — Cloud Security Incident Investigation

Correlate an unapproved read with transfer telemetry

~~~text
Record IDs in source order: L1, O2, N2, N3
ACTOR=dev
REQUEST=q2
BYTES=1000
TRANSFER=r3,30
~~~

Expect audit retention, scoped session review and a distinction between actor identity and human intent.

## CYB-051 — Incident Severity Classification

Use business impact and duration to assign severity

~~~text
Record IDs in source order: S3, M4, M5
SERVICE=billing
MINUTES=10
P2_COUNT=1
TRANSFER=P2,P1
~~~

Ask for service-owner confirmation and restored customer outcomes before downgrade.

## CYB-052 — Phishing Investigation

Scope mailbox delivery and user interaction without opening links

~~~text
Record IDs in source order: D2, D4, C2
CAMPAIGN=bill
DELIVERED=2
PRIORITY=ivy
TRANSFER=2,1
~~~

Expect a distinction between exposure, interaction and compromise. Keep the blocked mailbox out of the delivery count.

## CYB-053 — Endpoint Alert Investigation

Follow process ancestry and compare deployment scope

~~~text
Record IDs in source order: P3, P4, F2
HOST=w2
PARENT=editor
EVENT=F2
TRANSFER=b,3
~~~

Require a host-scoped join. Ask about publisher verification, file purpose and the cost of interrupting work.

## CYB-054 — Incident Timeline Reconstruction

Normalize timestamps and deduplicate event IDs

~~~text
Record IDs in source order: A1, E1, N1, E2
ORDER=E1,A1,E2,N1
FIRST=14:02
SPAN=7
TRANSFER=11:56
~~~

Ask for the clock correction source and retention of raw timestamps alongside normalized times.

## CYB-055 — Incident Response and Escalation

Calculate escalation deadlines and route unacknowledged cases

~~~text
Record IDs in source order: A2, A3, A5, R1
TEAM=privacy
FALLBACK=16:12
DEADLINE=16:20
TRANSFER=12:00,12:07
~~~

Require impact, verified facts, pending checks, accountable team and next update. These are fictional internal SLAs.

## CYB-056 — SOC Analyst Interview Challenge

Reconcile negative findings with missing telemetry

~~~text
Record IDs in source order: A1, B1, Q1
FEED=payroll
MISSING=60
AGE=21
TRANSFER=3,hold
~~~

Ask for explicit uncertainty, a backfill request and a decision to hold until coverage is restored.

## CYB-057 — SIEM Investigation Challenge

Distinguish duplicate ingestion from recurrence

~~~text
Record IDs in source order: R1, R2, R6
UNIQUE=3
RAW=4
REPEATED=b
TRANSFER=3,2
~~~

Require a comparison of both decisions and a reason to monitor duplication separately.

## CYB-058 — Identity Incident Challenge

Test attribution using competing session evidence

~~~text
Record IDs in source order: L2, A1, K1
ACCOUNT=tao
SESSION=t2
ALTERNATIVE=m1
TRANSFER=v2,jo
~~~

Require neutral wording and a request for independent corroboration. Do not accept certainty about a person.

## CYB-059 — Cloud Security Interview Challenge

Distinguish stale inventory from a failed remediation

~~~text
Record IDs in source order: T2, V2, A1
ASSET=elm
RECEIPT=T2
MINUTES=6
TRANSFER=13,reopen
~~~

Require a scoped re-open decision, fresh effective-state check and preservation of the read evidence.

## CYB-060 — Final SOC Analyst Shift Simulation

Prioritize a mixed queue and defend an evidence-based escalation

Use the [shift evidence key](21-shift-rubric.md).
