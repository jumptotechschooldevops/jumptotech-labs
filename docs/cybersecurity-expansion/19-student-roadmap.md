# From first finding to shift handover

Start with the Linux and networking stages of the Cybersecurity Analyst path. Practice reading text, checking permissions, sorting timestamps and following a connection between hosts. These foundations are outside the 60 security labs and the hours below.

For each case read the task, inspect the evidence and write down the identifiers that support your decision. Use Verify, read the failed checks and retry. Take one hint only when you can explain what is blocking you. Save any work needed for discussion before ending a session. Never open message links or contact a real service.

## Standard homework schedule

Use three sessions per week. Complete the first two labs, then the next two, then the fifth with a short spoken briefing. Add 30 minutes per week for debrief and retries. Listed minutes are exercise estimates.

| Week | Module | Labs | Minutes | Demonstration |
|---|---|---|---:|---|
| 1 | Security Fundamentals | CYB-001–CYB-005 | 130 | Translate a finding into a bounded risk statement. |
| 2 | Linux Security | CYB-006–CYB-010 | 165 | Verify the state after a Linux configuration change. |
| 3 | Network Security | CYB-011–CYB-015 | 155 | Explain the difference between policy and observed traffic. |
| 4 | SOC Operations | CYB-016–CYB-020 | 170 | Build an incident from several independent indicators. |
| 5 | Windows security fundamentals | CYB-021–CYB-025 | 100 | Interpret Windows event and access exports. |
| 6 | Active Directory and IAM | CYB-026–CYB-030 | 125 | Trace identity permissions and justify review decisions. |
| 7 | SIEM and KQL interpretation | CYB-031–CYB-035 | 150 | Evaluate query logic without a live SIEM. |
| 8 | Alert investigation and incident response | CYB-036–CYB-040 | 175 | Decide when to contain, preserve evidence or release a host. |
| 9 | Identity governance | CYB-041–CYB-045 | 125 | Audit access over the employee and service-account lifecycle. |
| 10 | Cloud security investigations | CYB-046–CYB-050 | 150 | Distinguish a cloud permission from observed impact. |
| 11 | Incident response decisions | CYB-051–CYB-055 | 175 | Defend priority, evidence scope and response deadlines. |
| 12 | SOC interview practicum | CYB-056–CYB-060 | 215 | Brief a reviewer and take ownership of the next shift. |

## Alternative schedules

- **24 weeks alongside work.** Split each row over two weeks. Submit the first three cases in week one, then the last two and a short recorded or live defense in week two.
- **Six-week intensive.** Pair consecutive rows, starting with modules 1 and 2. Do two labs per weekday. Reserve an extra review session after modules 4, 8 and 12.
- **Final assessment.** Reserve a fresh 55-minute sandbox session for CYB-060 and a separate instructor debrief. Give yourself time to copy both reports before ending the session.

## Entry check and worked examples

Complete LINUX-007 before CYB-003. Demonstrate reading a log, filtering by
a literal, sorting timestamps and checking the output. In the same UTC day,
a failure at 09:59:48 followed by success at 10:00:12 is 24 seconds apart.
A successful login records an outcome. Establishing who acted requires
additional evidence.

- Before 021, distinguish a principal (an account) from a session (one period of access). Session 8 on PC-A and session 8 on PC-B do not establish a match. Compare machine, boot, identity and time.
- Before 026, draw Jo → editors → publishing → write. Two membership edges lead to one grant. Check for other paths and explicit restrictions before recommending removal.
- Before 031, separate event time from arrival. A record created at 14:50+02:00 arrived at 12:57Z, seven minutes after 12:50Z. A lease ending at 12:50Z under an exclusive upper bound cannot identify that device at 12:50Z.
- Before 032, filter rows before counting, then project only requested columns. Two records for one account can produce two joined rows. Do not infer a sort order without an explicit sort.
- Before 036, separate detection from impact. A blocked request with no successful follow-up may still need investigation. Record owner, decision, unknowns and next check in UTC.
- Before 040, budget 25 minutes for the exercise and 10 for the defense within the 35-minute estimate.

### Offline query workshop

From a local course checkout, use Node to list tables with
`node scripts/cyber-query-practice.mjs`. Try
`node scripts/cyber-query-practice.mjs 'Signins | project User'`.
The small teaching interpreter supports a limited pipeline on built-in
synthetic rows. It is separate from the sandbox. Predict the output first,
then save your command and observed rows. Change a boundary and explain
the difference. For 032 use Time (minutes), Result and User in Signins.
For 033 use Decision and User in Access with
`summarize Hits=count() by User`. For 034 use
`Login | join kind=inner Asset on Host` and compare counts by Risk.
This gives no Microsoft service experience.

### What to submit

Save an evidence note outside the disposable session. Separate observations
(record IDs, times and relevant fields), conclusion, counterexample,
confidence, authorized next step, owner and update time. Mark missing
information explicitly. A platform completion records technical checks.
Your instructor separately evaluates reasoning, including a new case.
