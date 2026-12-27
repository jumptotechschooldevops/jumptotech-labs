# SOC interview readiness

Use the following prompts after the matching lab. Ask for a one-minute answer without the hints. Score one point each for evidence, correct interpretation, explicit uncertainty and a concrete next step. A suggested mock-interview benchmark is at least 3/4 on each of 056–059 with no unsupported accusation or unsafe action. Rehearse weak areas with the linked module. Automatic grades alone cannot establish job readiness.

| Lab | Interview prompt |
|---|---|
| CYB-001 | You find a file with world-writable permissions on a production host. How do you decide the correct permission, rather than just locking it to 600 and moving on? |
| CYB-002 | A ransomware attack takes a server offline for six hours but changes no data and discloses nothing. Which part of the CIA triad did it actually break, and why not the others? |
| CYB-003 | How would you distinguish a suspicious success from a confirmed account compromise? |
| CYB-004 | A vulnerability scanner flags 'one or more world-writable files' with no path. Walk me through finding it without reading every file by hand. |
| CYB-005 | Why would you lock a rogue account instead of deleting it immediately? |
| CYB-006 | How does a credential-spraying attack look different in a log from a brute-force attack against one account? |
| CYB-007 | Why disable password authentication on a jump host instead of just requiring a strong password? |
| CYB-008 | A `kill` on a suspicious process doesn't stop it. What do you try next, and why does it work? |
| CYB-009 | What is wrong with `NOPASSWD: ALL` even on a service account that nobody logs into interactively? |
| CYB-010 | An attacker left both an SSH key and a cron job as backdoors. If you can only remove one right now, which do you remove first, and why? |
| CYB-011 | Why is Telnet a security finding on a modern network even if nothing has gone wrong with it yet? |
| CYB-012 | Firewall rules are evaluated first-match-wins. What does that mean for a broad `allow all` rule placed before a specific deny rule? |
| CYB-013 | What makes a sequence of DNS queries look like malware beaconing rather than a person browsing the web? |
| CYB-014 | Why isolate the guest Wi-Fi zone specifically, and not every zone from every other zone? |
| CYB-015 | A port scan alone and a port scan followed by one successful connection are very different severities. Why? |
| CYB-016 | Two alerts fired: one 340 times on a medium-criticality asset, one once on a critical asset with confirmed impact. Which do you work first, and why does volume not decide this? |
| CYB-017 | Two tickets look unrelated — failed logins on a web portal, failed logins on a VPN. What one fact would make you treat them as a single incident? |
| CYB-018 | A phishing email's display name says 'IT Support' from your own company. Why doesn't that prove anything? |
| CYB-019 | Why does the order of a timeline matter for a post-incident review, beyond just getting the facts right? |
| CYB-020 | You find a real, active threat and two routine alerts in the same queue. What do you do first: write the report, or stop the threat? |
| CYB-021 | What further evidence would distinguish a retry from unauthorized access? |
| CYB-022 | Why would joining only on session ID misattribute privileges? |
| CYB-023 | How would you verify a permission change without granting extra access? |
| CYB-024 | What evidence would you request before closing a patch ticket? |
| CYB-025 | Why might an absence of failures indicate a monitoring gap? |
| CYB-026 | What other users might lose access if you remove a nested group? |
| CYB-027 | How would you check for an emergency approval before escalation? |
| CYB-028 | Why verify ownership before disabling a service identity? |
| CYB-029 | How could a second role invalidate this remediation? |
| CYB-030 | What controls would you require while an exception is active? |
| CYB-031 | What would you inspect before attributing a gap to the collector? |
| CYB-032 | Why use adjacent half-open time windows? |
| CYB-033 | How could duplicate ingestion distort this alert? |
| CYB-034 | How would two inventory rows for the same host affect results? |
| CYB-035 | Which additional log would confirm the user behind the application session? |
| CYB-036 | How would you tune this rule without suppressing future incidents? |
| CYB-037 | What would change if a blocked host also had a confirmed detection? |
| CYB-038 | How would you preserve this discrepancy for review? |
| CYB-039 | Who should confirm the service is healthy after containment? |
| CYB-040 | Give a one-minute handoff with residual risk and a rollback trigger. |
| CYB-041 | How do you avoid removing still-approved project access? |
| CYB-042 | What compensating control could cover a small team? |
| CYB-043 | Why can a successful MFA challenge still warrant investigation? |
| CYB-044 | Describe a rotation that avoids a payroll outage. |
| CYB-045 | What would prove that offboarding was effective across services? |
| CYB-046 | What would a role session alone fail to prove? |
| CYB-047 | Which evidence separates exposure duration from confirmed access? |
| CYB-048 | Why can a restrictive group fail to protect an instance? |
| CYB-049 | How would you validate a narrower policy without touching production? |
| CYB-050 | What containment can you request while preserving cloud evidence? |
| CYB-051 | What evidence would support a severity downgrade? |
| CYB-052 | Does a click prove compromise? Which records would you request next? |
| CYB-053 | What information would help determine whether isolation is justified? |
| CYB-054 | How would you represent uncertain timestamps in a case report? |
| CYB-055 | What belongs in the first escalation when scope is incomplete? |
| CYB-056 | How would you correct a premature all-clear to a manager? |
| CYB-057 | How does a threshold of four behave before and after deduplication? |
| CYB-058 | How would you report attribution without accusing an employee? |
| CYB-059 | How would you explain the conflicting observations to an engineering lead? |
| CYB-060 | Give a two-minute handover. What changes if the recipient is later confirmed to be approved? |
