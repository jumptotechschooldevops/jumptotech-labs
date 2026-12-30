# Certification Coverage — First 20 Labs

> Original planning snapshot. See [curriculum through CYB-040](14-curriculum.md) for delivered scope and remaining work.

**Record.** 2026-12-24. Certification mapping is read directly from each
lab's `certification:` block (free-text `certification` and `domains`
fields per the schema — see `certificationSchema` in
`services/lab-orchestrator/src/lab-definition.ts`). These are coverage
claims, not official objective numbers or weights — the schema deliberately
has no percentage field, because official exam objectives and their weights
change and nothing in the platform should depend on a fixed set.

## Coverage by certification

| Certification | Labs mapped | Domains referenced |
|---|---|---|
| CompTIA Security+ | All 20 | `general-security-concepts`, `security-architecture`, `security-operations` |
| ISC2 CC | CYB-001, 002, 004, 005, 007, 009, 012, 014, 015, 019, 020 | `security-principles`, `incident-response`, `network-security` |
| Microsoft SC-200 | CYB-003, 006, 008, 010, 011, 013, 015, 016, 017, 018, 019, 020 | `threat-detection`, `security-operations` |

## Coverage by module

| Module | Security+ | ISC2 CC | SC-200 |
|---|---|---|---|
| 1 — Security Fundamentals | 5/5 | 5/5 | 1/5 (CYB-003 only) |
| 2 — Linux Security | 5/5 | 2/5 (CYB-007, CYB-009 indirectly via least-privilege; CYB-010 directly) | 4/5 |
| 3 — Network Security | 5/5 | 3/5 | 2/5 (CYB-013, CYB-015) |
| 4 — SOC Operations | 5/5 | 1/5 (CYB-020) | 5/5 |

## What this does and does not claim

- This **does** claim: a student who completes all 20 labs has hands-on
  practice directly relevant to topics these three certifications examine,
  verified against each certification's own publicly documented domain
  areas at the time this was written (2026-12-24).
- This **does not** claim: completeness against any certification's full
  objective list, official endorsement by CompTIA, ISC2, or Microsoft, or
  that the domain strings used here are the certifications' own official
  domain names verbatim — they are this platform's own short, consistent
  slugs for readability (matching the convention every other track already
  uses, e.g. `LINUX-001`'s `essential-commands` for LFCS).
- Exam objectives and domain weights change on each certification's own
  schedule. Treat this table as a snapshot, not a live mapping — re-verify
  against the certification's current objectives document before using it
  in marketing or student-facing promises about exam readiness.

## Gaps (not yet covered, candidates for the next 40 labs)

- No Active Directory, Windows-specific, or Microsoft Sentinel/KQL lab yet —
  all three certifications examine these; see
  [08-60-labs-roadmap.md](08-60-labs-roadmap.md) for why these are blocked on
  infrastructure the sandbox does not yet provide.
- No hands-on vulnerability-scanner lab (Nessus/OpenVAS-style output
  interpretation) — Security+ and SC-200 both examine this.
- No cloud security (AWS IAM security-specific, not the existing AWS track's
  general IAM labs) lab yet, though the existing `aws` track's IAM labs are
  a close relative and worth cross-referencing for a student on this path.
