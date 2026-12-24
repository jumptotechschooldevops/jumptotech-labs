# TF-EXPANSION-005 — Certification Coverage Matrix

> **Correction (TF-EXPANSION-005A audit).** This document is wrong on two
> counts and is superseded by `28-certification-objective-coverage.md`:
> (1) it calls the exam "Terraform Associate (003)"; the actual catalog,
> read directly from `origin/platform-terraform`'s `certification-004.yaml`
> this audit, is **Terraform Associate (004)**, with domain 6 titled
> "Terraform state management" and domain 8 "HCP Terraform" (not the
> titles used below); (2) it maps at domain level and treats that as
> objective coverage, which the audit task explicitly warned against.
> Left below unedited so the original claims stay visible.

Maps the Terraform Associate (003) exam's 8 domains / 37 objectives
(as recorded in `09-certification-inventory.md` §7, from
`certification-004.yaml`'s own declared objective codes) against the 35
shipped Terraform labs' `certification.domains` fields, after the
domain-number corrections described in `21-core-curriculum-completion.md`
§7.

This is a **lab-level, domain-level** matrix — individual labs declare
which domain(s) they touch, not which lettered sub-objective (`3a`,
`3b`, …). Sub-objective-level mapping would need every lab's
`certification` block extended with letter-level codes, which no lab in
this track currently declares; that gap is named explicitly in §4.

## 1. Domain coverage

| # | Domain | Objectives | Labs citing this domain | Lab count |
|---|---|---|---|---|
| 1 | Infrastructure as Code with Terraform | 1a–1c (3) | *(none numerically — see §3)* | 0 |
| 2 | Terraform Fundamentals | 2a–2d (4) | TF-004 | 1 |
| 3 | Core Terraform Workflow | 3a–3g (7) | TF-010, TF-011, TF-012, TF-024, TF-029, TF-032, TF-033 | 7 |
| 4 | Terraform Configuration | 4a–4h (8) | TF-002, TF-003, TF-005, TF-006, TF-008, TF-013, TF-014, TF-016, TF-017, TF-018, TF-020, TF-021, TF-025, TF-030 | 14 |
| 5 | Terraform Modules | 5a–5d (4) | TF-007, TF-015, TF-032 | 3 |
| 6 | Terraform State Management | 6a–6d (4) | TF-019, TF-023, TF-026, TF-027, TF-028, TF-032, TF-034, TF-035 | 8 |
| 7 | Maintain and Transform Infrastructure | 7a–7c (3) | TF-004, TF-009, TF-022, TF-034, TF-035 | 5 |
| 8 | HCP Terraform Capabilities | 8a–8d (4) | TF-031 | 1 |

**All 8 domains have at least one hands-on lab** except domain 1, which
is a vocabulary artifact rather than a true gap (§3). Domains 3, 4, and 6
are the most heavily exercised, matching the curriculum's actual center
of gravity (workflow, configuration language, and state).

## 2. Per-domain detail

**Domain 2 — Terraform Fundamentals** is thin: one lab (TF-004, state
basics). This domain's other sub-objectives (what Terraform is, client/
server vs. agentless, multi-cloud provisioning concepts) are closer to
pure conceptual material than hands-on lab material and are better suited
to the certification study units already inventoried in
`09-certification-inventory.md` §6, not a new Terraform CLI lab.

**Domain 8 — HCP Terraform Capabilities** has exactly one lab (TF-031),
by design: this domain genuinely needs a hosted remote-execution platform
to demonstrate directly, which this track's offline sandbox cannot
provide (see `21-core-curriculum-completion.md` §5 on why TF-027/028/035
do not attempt to fake this either). TF-031's written-analysis-plus-syntax
design is the honest ceiling for this domain inside this track; deeper
coverage requires either a real HCP Terraform trial account (out of scope
— "do not access AWS" / no external accounts) or the existing
certification question bank (`labs/terraform/questions/domain-8-hcp-terraform.yaml`,
12 questions, already complete per the prior inventory).

## 3. Domain 1 — a vocabulary gap, not a content gap

TF-001 (Terraform Init, Plan & Apply) is, in substance, this track's
Infrastructure-as-Code-concepts lab — but its `certification.domains`
field uses kebab-case labels (`use-the-terraform-cli`,
`read-and-write-configuration`) instead of the canonical numeric domain
code `'1'`. This is the exact inconsistency `03-gap-analysis.md` §5
already named ("certification-domain vocabulary standardization...
across existing + recovered labs using different domain vocabularies side
by side") and predates this task. It was not fixed here — touching
TF-001's certification metadata is a one-line, low-risk change, but it is
a different lab than any this task was asked to implement, and bundling
an unrelated metadata fix into a curriculum-completion task risks hiding
it from review. **Recommended as a single, separate, reviewable fix**:
change TF-001's `domains` to `['1']` (or `['1', '2']`, since its content
plausibly also touches Fundamentals) and re-run `validate:labs`.

## 4. Known gaps, named plainly

- **No lab maps to individual lettered sub-objectives.** Every lab's
  `certification.domains` field is domain-level (`'4'`), never
  sub-objective-level (`'4e'`). The question bank (101 questions, 37
  objective codes, already inventoried) is sub-objective-complete; the
  labs are not, and this task did not add sub-objective codes to any
  lab's `certification` block, new or old. Doing so retroactively across
  35 labs is a distinct, sizeable task of its own.
- **Domain 1's numeric gap** (§3) — one lab, one metadata fix, not fixed
  in this task.
- **Domain 2 is thin** (§2) — defensible as written, but a future wave
  adding one more domain-2-only lab (e.g., a short "Terraform vs. other
  IaC tools, in your own words" written lab, following TF-027/031's
  pattern) would close it convincingly.
- **No lab exercises domain 8's policy-as-code sub-objective hands-on**
  (Sentinel/OPA enforcement) — TF-031 writes about it, correctly, but
  cannot run a real policy check offline. This is the same ceiling as the
  rest of domain 8 and is not a new gap.

## 5. Conclusion

With the TF-001 domain-label fix applied (§3, recommended but not made
here), this track would have **genuine hands-on lab coverage touching
all 8 exam domains**, with the deepest coverage exactly where the real
exam weights it heaviest (domains 3, 4, 6). The honest remaining gap is
depth within domains 2 and 8, both of which are structurally limited by
this track's deliberate, security-motivated choice never to require a
real cloud account or a real remote execution platform — a constraint
worth keeping, not working around.
