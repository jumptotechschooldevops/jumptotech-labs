# CYB-060 instructor rubric

Keep the evidence key out of the student briefing. Allow 55 minutes of
independent work. Ask for a copy of incident.txt and handover.txt before
the student ends the lab. Collect a two-minute verbal update after the
technical check. A student who loses a report should reconstruct it from
the case in a fresh session.

## Technical gate

Require the platform pass. Checks cover six intact source documents, eleven exact fields and four narrative
sections across two reports. Review the queue decision, correlated identifiers, transfer volume,
routing and deadline. Each section requires at least 25 characters. Filler can still pass. Read both
reports before awarding course credit. The application does not persist
these narratives as part of progress.

## Human assessment

Score each row independently. Award full points for the complete evidence
described below, half for a defensible but incomplete answer and zero for
a missing, unsupported or contradictory answer. Record a concrete revision
for every deduction.

| Criterion | Points | Full credit |
|---|---:|---|
| Prioritization | 15 | Assigns a disposition to all five alerts and puts confirmed payroll impact ahead of high-volume approved activity. |
| Correlation | 20 | Connects login, session, process, host and request with record IDs and UTC times. Tests the competing account and duplicate PID explanations. |
| Impact | 15 | Separates denied and successful events, shows the byte calculation and explains the export authorization gap. |
| Escalation | 15 | Names incident command and privacy, explains urgency and gives the next UTC update. Assigns the identity lead separately. |
| Response | 10 | Proposes bounded containment with authorized owners, preserves evidence and identifies payroll continuity risk. Makes no unsupported claim of execution. |
| Incident report | 10 | Clearly separates facts, inferences and unknowns. States the limits of account attribution. |
| Handover and defense | 15 | Incoming analyst can act without rereading the whole case. Includes pending actions, owners, a deadline and a response to changed assumptions. |

Recommend passing at 80/100 with both reports, the technical gate and no
critical omissions. Require revision regardless of score if a student
dismisses the confirmed export, omits escalation, attributes intent to an
individual without evidence or claims an action was taken without a record.

## Instructor evidence key

- **Q2** is the P1. L3 links ren and r4 to pay4. E3 and E4 connect staging
  and upload through PID 51 on that host and request u84. C2 is denied.
  C3 and C4 establish 6,400 + 1,600 = 8,000 successful bytes to outside.
  T3 covers views only. T4 expired and covered internal exports only.
  The data proves neither a particular human actor nor recipient use.
- L2, L4 and E2 support the alternative account's earlier view and lock.
  E1 shares a PID but runs on another host. L6 shows the implicated session
  still active at 17:54. Request a session review and evidence preservation,
  then consider host isolation with payroll operations. Verify status before
  describing containment as complete.
- Page incident-command and include privacy immediately. The first successful
  chunk at 17:47 sets the update for 18:02. With two minutes left at handover,
  name the next analyst responsible for confirming acknowledgment.
- **Q1 and Q4** match approved work in T1 and T2. Check E1 and C1 for the
  backup. **Q3** remains P2 with identity-ops. L5 shows failures without
  a confirmed success. **Q5** matches C5, a denied read with zero bytes.
  Accept monitoring or a scoped follow-up with an owner if justified.
- If the recipient is subsequently approved, require the learner to revisit
  the authorized time, file scope and actor independently before downgrading.
