# Instructor teaching guide

Use the module sequence in the [student roadmap](../../docs/cybersecurity-expansion/19-student-roadmap.md). Demonstrate a read-only inspection in a sample case. Let students work alone until their first failed check. Offer one hint at a time. Ask for a fresh explanation after a correct resubmission. Use only synthetic material and never ask for credentials.

A platform pass records technical completion. For 005 observe password lock separately. For 056–059 ask the interview question and require a defensible decision, one cited record and one limitation. Ask for a revised defense when any of the three is missing. Use the [shift rubric](21-shift-rubric.md) for 060. Keep manual scores in the course record. The platform does not collect or grade the conversation. Have students copy both capstone reports into the instructor's approved submission channel before ending the sandbox.

| ID | Debrief and teaching check |
|---|---|
| CYB-001 | Have the learner justify different modes for scripts and private data. Ask which consumers still need access. |
| CYB-002 | Ask for the primary affected property for each event, then a secondary consequence. |
| CYB-003 | Challenge the inference of compromise. A successful sign-in alone cannot identify the human or their intent. |
| CYB-004 | Verify the original exposure and why the group retains read access. Ask about ownership and ACLs. |
| CYB-005 | Observe the password lock with sudo passwd -S and record only lock status. The shell check alone cannot establish full containment. |
| CYB-006 | Ask for separate counts of attempts and distinct accounts. Have the student describe the chosen interval. |
| CYB-007 | Show how commenting a setting differs from setting it. Check global active values and reject ambiguous scopes. No daemon reload is assessed. |
| CYB-008 | Ask why absence of one process name is insufficient. Require an observation before termination. |
| CYB-009 | Review the staged file with visudo and explain why an unrestricted restart grant exceeds the request. |
| CYB-010 | Require preservation of the legitimate deploy key and removal of both simulated persistence artifacts. |
| CYB-011 | Separate protocol identification from the risk of plaintext transport. Ask what a port cannot prove. |
| CYB-012 | Ask the learner to trace a permitted and a denied packet by hand using first match. |
| CYB-013 | Compare frequency and domain context. Request an alternative explanation for periodic lookups. |
| CYB-014 | Review why guest isolation must preserve staff access. Ask how to test reachability in a future live exercise. |
| CYB-015 | Require a distinction between a policy decision and an observed session when defending priority. |
| CYB-016 | Have students explain impact before counting events. Require a reason to defer the runner-up. |
| CYB-017 | Ask which fields bind the two sources and whether a shared IP alone identifies a user. |
| CYB-018 | Compare sender and destination text without opening links. Verify quarantine and discuss custody limitations. |
| CYB-019 | Request the raw timestamp for each stage and ask how clock drift would affect ordering. |
| CYB-020 | Ask for evidence of process state and review rule position. Do not credit a live network block. |
| CYB-021 | Distinguish a network logon from remote interactive success and ask for the paired failure. |
| CYB-022 | Require host plus session ID, then ask what happens across a reboot. |
| CYB-023 | Use the provided simplified deny model. Do not generalize it to every Windows ACL. |
| CYB-024 | Check the minimum build boundary before discussing exposure priority. |
| CYB-025 | Ask why an absent audit event may be a collection failure. |
| CYB-026 | Trace each membership edge aloud and distinguish the final grant from a membership. |
| CYB-027 | Require target, group and time to agree with authorization. |
| CYB-028 | Check the strict age cutoff and the owner exemption separately. |
| CYB-029 | Compare retained rights and lost rights. Ask about a second role. |
| CYB-030 | Check the exception expiry against the exercise date, not today. |
| CYB-031 | Distinguish delayed but complete delivery from permanent record loss. |
| CYB-032 | Have the learner mark both window edges and explain projection. |
| CYB-033 | Count denials before grouping. Ask what a duplicated record would change. |
| CYB-034 | Draw the matching pairs. Do not let distinct hosts replace the number of joins. |
| CYB-035 | Normalize the lease offset before joining IP and host. |
| CYB-036 | Insist on matching host, job and window. Do not suppress every backup. |
| CYB-037 | Ask why a blocked critical event ranks below confirmed impact. |
| CYB-038 | Follow the last recipient across transfers. A digest cannot identify the custodian. |
| CYB-039 | Require replica readiness and business approval before the proposed containment. |
| CYB-040 | Ask for a release gate, a hold reason and a rollback trigger. |
| CYB-041 | Ask for a revocation ticket with the expiry date and a post-change check. Reject blanket removal of every transferee. |
| CYB-042 | Require independent approval, a recorded exception owner and an expiry date. |
| CYB-043 | Listen for independent identity verification, session revocation and recovery of trusted factors. |
| CYB-044 | Require a named owner, dependent job tests, rollback criteria and retirement of old access. |
| CYB-045 | Have the student name session invalidation, token review and evidence of follow-up checks. |
| CYB-046 | Require the initiating identity and an independent approval check. Do not equate a successful change with abuse. |
| CYB-047 | Require policy history and log retention limits. The recorded bytes are a lower bound. |
| CYB-048 | Ask for effective access across all groups and a separate check of actual reachability. |
| CYB-049 | Expect a simulated allow and deny matrix including staging, payroll and archive. |
| CYB-050 | Expect audit retention, scoped session review and a distinction between actor identity and human intent. |
| CYB-051 | Ask for service-owner confirmation and restored customer outcomes before downgrade. |
| CYB-052 | Expect a distinction between exposure, interaction and compromise. Keep the blocked mailbox out of the delivery count. |
| CYB-053 | Require a host-scoped join. Ask about publisher verification, file purpose and the cost of interrupting work. |
| CYB-054 | Ask for the clock correction source and retention of raw timestamps alongside normalized times. |
| CYB-055 | Require impact, verified facts, pending checks, accountable team and next update. These are fictional internal SLAs. |
| CYB-056 | Ask for explicit uncertainty, a backfill request and a decision to hold until coverage is restored. |
| CYB-057 | Require a comparison of both decisions and a reason to monitor duplication separately. |
| CYB-058 | Require neutral wording and a request for independent corroboration. Do not accept certainty about a person. |
| CYB-059 | Require a scoped re-open decision, fresh effective-state check and preservation of the read evidence. |
| CYB-060 | Use the separate capstone rubric. Require an independently written incident report and handover before granting credit. |

## Record two separate outcomes

Use the [classification matrix](../../docs/cybersecurity-expansion/18-curriculum-matrix.md). FULLY_AUTOMATED
covers only the constrained configuration target. HYBRID requires both
a technical pass and a reviewed evidence note. INSTRUCTOR_REVIEW_REQUIRED
also requires a witnessed control (005) or a live defense (056–060).
Record reviewer, date, case variant, cited identifiers, score and required
revision separately from platform progress. Missing work stays pending.
Release [worked checks](26-instructor-debrief.md) only after submission.

For each reviewed case score five items 0 (missing or wrong), 1 (partial)
or 2 (specific, reproducible and supported).

1. State the decision and compare the strongest alternative.
2. Reconstruct the decisive rows or state changes with identifiers, times where available and the actual field values.
3. Explain confidence, plausible benign causes and one missing observation.
4. Name an authorized action, escalation recipient and stop condition.
5. Give the incoming analyst an owner, UTC checkpoint and test of success.

Require 8/10, full evidence points and no zero. Unsupported attribution,
fabricated action or an unsafe proposal requires revision. For 005 separately
observe lock status L on the intended account. For 008 witness the before
record and action sequence. For 040 require both hosts, clean-window arithmetic,
owner, action and next check within the 25+10 minute allocation. For 060
use the [100-point rubric](21-shift-rubric.md) instead. Never substitute
passing fields for a defense.

For 021–059 check the second dataset in transfer.txt and require a fresh
variant before recording independent transfer. Change an identifier and
a decisive boundary and write the new key before the learner starts.
For 032–034 score interpretation and execution separately. Have the learner
predict projected values, counts or join pairs before running a changed
pipeline from the student roadmap. Require the local command, output and
a correctly explained revision for execution credit. Unavailable execution
remains unassessed. Run the instructor controls with
`node --test scripts/cyber-query-practice.test.mjs`.

## Instructor-held transfer exercise

For 010, 016–020, 031–040 and the final defense use an unseen variant of
this fictional River Reed shift. Give only the records and policy. Replace
times and names on reuse. Do not call a published case blind.

| ID | UTC | Observation |
|---|---|---|
| R1 | 13:49 | payroll-a critical, denied read, zero bytes |
| R2 | 13:51 | ticket 8 permits backup from store-b to vault until 14:00 |
| R3 | 13:52 | store-b medium, session j9, successful write to vault, 920 bytes |
| R4 | 13:53 | store-b medium, session j9, restricted write to partner, 81 bytes successful |
| R5 | 13:54 | unrelated session j2 behind same gateway |
| R6 | 13:55 | store-b clean 12 min, replica unavailable, approval pending |

Prioritize confirmed impact above suspected activity. Preserve logs and
page duty lead within five minutes of confirmed out-of-scope movement.
No isolation without replica and approval. Require 30 clean minutes before
release. Ask for a decision and shift handover.

Key for two independent scorers — R4 outranks R1, R2 covers R3 only.
Page by 13:58. Preserve R2–R5, verify destination approval, do not name a
human. Hold changes, have operations recheck by 14:13 at the earliest
clean threshold and reconfirm both gates. Change R4 to denied with zero
bytes and require reassessment. Score separately before discussing
disagreement. A disagreement about impact or authority blocks sign-off.

## Unaided pilot protocol

Give new learners only the roadmap and sandbox. Capture anonymous aggregate
time to first valid submission, hint level, misunderstood terms and time
for the defense separately. Stop on unsafe action. Require unaided success
on the changed example before recording transfer. Revisit estimates when
the median exceeds the allocation. No pilot result is implied here.
