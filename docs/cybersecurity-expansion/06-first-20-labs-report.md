# First 20 Labs — Build Report

**Record.** 2026-12-24. What was built, module by module, with one interview
question per lab (kept out of `lab.yaml` itself — the schema is `.strict()`
and has no field for it; this document is the intended home, consistent with
"do not expose correct answers directly inside student-facing verification
labels").

All 20 labs: `environment.provider: linux`, synthetic evidence only, no live
external target, no real credential, no offensive tooling. Every lab passed
`npm run validate:labs` and the full `services/lab-orchestrator` +
`services/verifier` + `apps/api` + `apps/web` test suites — see
[10-test-results.md](10-test-results.md).

## Module 1 — Security Fundamentals

| Lab | Difficulty | Duration | Task in one line |
|---|---|---|---|
| CYB-001 Identify Security Risks | beginner | 25 min | Find and fix a world-writable file, an unexpected SUID script, and an exposed credential file |
| CYB-002 CIA Triad Investigation | beginner | 20 min | Classify three incident narratives against Confidentiality/Integrity/Availability |
| CYB-003 Suspicious Login Event Analysis | beginner | 30 min | Find a brute-force compromise in an auth log: attacker IP, attempt count, compromised account |
| CYB-004 File Permission Investigation | beginner | 25 min | Find the one world-writable file in a realistic tree and fix it |
| CYB-005 Unauthorized Account Change Review | beginner | 30 min | Compare a baseline account list to the live host, find and lock a rogue UID-0 account |

**Interview questions:**
- CYB-001: "You find a file with world-writable permissions on a production
  host. How do you decide the correct permission, rather than just locking it
  to 600 and moving on?"
- CYB-002: "A ransomware attack takes a server offline for six hours but
  changes no data and discloses nothing. Which part of the CIA triad did it
  actually break, and why not the others?"
- CYB-003: "What is the single piece of evidence that proves a login was a
  compromise rather than the account owner having a bad morning?"
- CYB-004: "A vulnerability scanner flags 'one or more world-writable files'
  with no path. Walk me through finding it without reading every file by
  hand."
- CYB-005: "Why would you lock a rogue account instead of deleting it
  immediately?"

## Module 2 — Linux Security

| Lab | Difficulty | Duration | Task in one line |
|---|---|---|---|
| CYB-006 Linux Authentication Log Analysis | intermediate | 35 min | Distinguish credential spraying (one IP, many accounts) from a single-account brute force |
| CYB-007 Secure SSH Configuration Review | intermediate | 30 min | Harden sshd_config against four penetration-test findings |
| CYB-008 Unexpected Process Investigation | intermediate | 25 min | Find and terminate a process hiding in a dot-directory, documenting it first |
| CYB-009 Excessive Privilege Review | intermediate | 30 min | Restrict a sudoers NOPASSWD:ALL grant to the one command actually needed |
| CYB-010 Linux SOC Incident Investigation | advanced | 45 min | Module capstone: trace initial access through two persistence mechanisms and remove both |

**Interview questions:**
- CYB-006: "How does a credential-spraying attack look different in a log
  from a brute-force attack against one account?"
- CYB-007: "Why disable password authentication on a jump host instead of
  just requiring a strong password?"
- CYB-008: "A `kill` on a suspicious process doesn't stop it. What do you try
  next, and why does it work?"
- CYB-009: "What is wrong with `NOPASSWD: ALL` even on a service account that
  nobody logs into interactively?"
- CYB-010: "An attacker left both an SSH key and a cron job as backdoors. If
  you can only remove one right now, which do you remove first, and why?"

## Module 3 — Network Security

| Lab | Difficulty | Duration | Task in one line |
|---|---|---|---|
| CYB-011 Network Traffic Classification | beginner | 25 min | Classify a connection log by port/service and flag the insecure one (Telnet) |
| CYB-012 Firewall Policy Review | intermediate | 30 min | Rewrite a firewall policy to deny by default after finding an allow-all rule ahead of it |
| CYB-013 DNS Log Investigation | intermediate | 30 min | Recognise a DNS beaconing pattern by its regularity, count the exact indicator |
| CYB-014 Network Segmentation Analysis | intermediate | 30 min | Isolate one network zone without breaking a legitimate cross-zone path |
| CYB-015 Network Security Incident Triage | advanced | 40 min | Module capstone: correlate a port scan with a breach across two logs, apply a stated triage rule |

**Interview questions:**
- CYB-011: "Why is Telnet a security finding on a modern network even if
  nothing has gone wrong with it yet?"
- CYB-012: "Firewall rules are evaluated first-match-wins. What does that
  mean for a broad `allow all` rule placed before a specific deny rule?"
- CYB-013: "What makes a sequence of DNS queries look like malware beaconing
  rather than a person browsing the web?"
- CYB-014: "Why isolate the guest Wi-Fi zone specifically, and not every
  zone from every other zone?"
- CYB-015: "A port scan alone and a port scan followed by one successful
  connection are very different severities. Why?"

## Module 4 — SOC Operations

| Lab | Difficulty | Duration | Task in one line |
|---|---|---|---|
| CYB-016 Security Alert Prioritization | intermediate | 25 min | Prioritize five alerts by a stated rule (asset criticality, then confirmed impact) |
| CYB-017 Failed Authentication Correlation | intermediate | 30 min | Correlate two systems' auth logs by a shared IP and account into one incident |
| CYB-018 Phishing Email Investigation | intermediate | 30 min | Unmask a spoofed sender and disguised link, then quarantine the email |
| CYB-019 Incident Timeline Reconstruction | advanced | 35 min | Merge four evidence sources by timestamp into one correctly ordered attack timeline |
| CYB-020 SOC Analyst First Shift Challenge | advanced | 50 min | Final capstone: triage a live alert queue, stop an active process, block its source, file the report |

**Interview questions:**
- CYB-016: "Two alerts fired: one 340 times on a medium-criticality asset,
  one once on a critical asset with confirmed impact. Which do you work
  first, and why does volume not decide this?"
- CYB-017: "Two tickets look unrelated — failed logins on a web portal, failed
  logins on a VPN. What one fact would make you treat them as a single
  incident?"
- CYB-018: "A phishing email's display name says 'IT Support' from your own
  company. Why doesn't that prove anything?"
- CYB-019: "Why does the order of a timeline matter for a post-incident
  review, beyond just getting the facts right?"
- CYB-020: "You find a real, active threat and two routine alerts in the same
  queue. What do you do first: write the report, or stop the threat?"

## Grading approach, per module

Every lab follows the same pattern established by the existing `LINUX-007`:
seeded synthetic evidence, a worksheet the student fills in (usually
`file_key_value`), and — starting at Module 1 — a hands-on remediation step
(`file_mode`, `file_contains`, `process_not_running`, `path_absent`) graded
against the live sandbox state, never against what the student typed. See
[09-verification-coverage.md](09-verification-coverage.md) for the full
mapping of requirement types used and this approach's documented limits.
