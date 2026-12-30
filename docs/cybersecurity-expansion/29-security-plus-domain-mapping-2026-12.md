# Security+ domain mapping and missing-domain summary — 2026-12-24

**Record, curriculum pass CYBER-CURRICULUM-003.** Builds on the
objective-by-objective crosswalk already in
[23-certification-coverage.md](23-certification-coverage.md); does not
duplicate it. This document (a) confirms the exam version used there is
still the current one, (b) states the missing-domain findings plainly in
one place, and (c) flags a second, separate metadata finding that the
objective-level crosswalk does not fix.

## Exam version confirmed current

- **CompTIA Security+ SY0-801 (V8)** launched 2026-11-17, five domains:
  1.0 General Security Concepts (16%), 2.0 Threats, Vulnerabilities, and
  Attacks (24%), 3.0 Security Architecture (19%), 4.0 Security Operations
  (27%), 5.0 Security Program Management and Oversight (14%), 27 objectives
  total. Re-confirmed today — this is the same version
  [23-certification-coverage.md](23-certification-coverage.md) already maps
  against ("Security+ SY0-801 V8"); no update needed on that account.
- **ISC2 Certified in Cybersecurity (CC)**, exam outline effective
  2026-09-01, 5 domains, 19 subobjectives. Also unchanged and already
  correctly cited.
- **Microsoft SC-200** skills-measured outline — no effective-date change
  found.

## Missing domains — Security+ SY0-801 V8 (7 of 27 objectives, 0 labs)

Pulled directly from the objective-level table already in
[23-certification-coverage.md](23-certification-coverage.md) — restated
here because item 6 of this task asks for the gap list on its own, not
buried in a 27-row table.

| Objective | What it covers | Why the catalog has nothing |
|---|---|---|
| 1.3 | Cryptographic solutions — PKI, certificates, symmetric/asymmetric encryption, hashing, salting, digital signatures | No lab touches cryptography at all |
| 2.2 | Threat actor profiles and motivations (unskilled to state-sponsored) | No lab asks who is behind an incident, only what happened |
| 2.6 | AI usage threats — prompt injection, jailbreaking, poisoning, hallucination, bias | Not attempted anywhere in the 60 labs |
| 3.1 | Architecture models — cloud, on-prem, hybrid, IaC, microservices, OT, air-gapped | The cloud labs (046–050) exercise AWS services, not architecture comparison |
| 4.6 | Automation and orchestration — provisioning, baselines, anomaly detection, CI/CD, AI integration | Every lab is manual investigation; nothing automates a response |
| 5.3 | Third-party risk — vendor selection, service agreements, vendor audits | No supply-chain or vendor scenario exists |
| 5.4 | Compliance program elements — training, monitoring, privacy rights, legal obligations | No lab models an ongoing compliance program |

These seven objectives are 1.3 + one each from domains 2, 3, 4, 5 — they are
spread across every domain, not concentrated in one, so no single new
module closes the gap; each would need its own lab (out of scope for this
pass — "do not add new labs").

## Missing domains — ISC2 CC (1 of 19 subobjectives)

| Objective | What it covers | Why the catalog has nothing |
|---|---|---|
| 1.5 | Ethical dilemmas in a security role | No lab poses a genuine ethics question (e.g., conflicting obligations, whistleblowing) |

This is the only ISC2 CC gap, and intact already.

## Missing domains — Microsoft SC-200

| Skill group | What it covers | Why the catalog has nothing |
|---|---|---|
| Automation | Playbook implementation in Sentinel/Logic Apps | No lab authors or runs an automated response playbook |

The remaining seven SC-200 skill groups all have at least a partial,
honestly-labeled artifact per
[23-certification-coverage.md](23-certification-coverage.md)'s own table.

## A second, separate finding: the domain *tags* are not the same as the objective *crosswalk*

The objective-level crosswalk above is precise and mostly complete. The
**coarse `certification.domains` tags inside each lab's own `lab.yaml`**
are a different, older piece of metadata, and they tell a less balanced
story. Counted directly from all 60 `lab.yaml` files today:

| Security+ domain tag | Labs tagged |
|---|---:|
| `security-operations` | 53 |
| `security-architecture` | 4 |
| `general-security-concepts` | 3 |
| `threat-vulnerabilities-mitigations` | 0 |
| `security-program-management-and-oversight` | 0 |

Every one of the 53 labs tagged `security-operations` is a defensible
placement on its own — nothing here is mislabeled — but as a **set**, this
tag distribution does not reflect the nuance the objective crosswalk
captures (several of those 53 labs actually exercise domain 5 objectives
like 5.1, 5.2 and 5.5, per the crosswalk's own rows, e.g. 025→5.1, 016→5.2,
005→5.5). Anyone who reads only the coarse tags — a dashboard, a catalog
filter, a quick report — will see "53/60 is Security Operations" and
nothing else, which **understates** domain 5 coverage and says nothing
about the real, larger gaps (domains 2.2/2.6/3.1/4.6/5.3/5.4 above).

**Recommendation, not performed in this pass:** retag the `certification`
block of the labs the crosswalk already identifies as domain-5 evidence
(at minimum 005, 016, 025, 027, per the crosswalk's own rows) to also carry
`security-program-management-and-oversight` alongside `security-operations`,
so a tag-level report and the objective-level crosswalk agree. This is a
metadata-only change (not a grading change) and was left out of this pass
because it touches ~50+ files for a reporting-accuracy benefit, which is
larger than the scope asked for here; flagging it is this document's job,
doing it is a follow-up task.

## What this does not claim

Passing a lab is evidence toward one objective's *practical* side, never
the whole objective, and never a prediction of exam readiness — this was
already the stated position in 23-certification-coverage.md and remains
true after this review. No new lab was added to close any gap, per this
task's own instruction.
