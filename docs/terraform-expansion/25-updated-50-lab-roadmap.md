# TF-EXPANSION-005 — Updated 50-Lab Roadmap

## 1. Status

**Core curriculum: 35 / 35 shipped (100%).** Every lab named in
`04-terraform-35-labs-roadmap.md` is implemented, fixture-tested, and
(except the two concept-only labs, TF-027/031, which never execute
anything) live-sandbox-tested against the real, unmodified
`jumptotech/lab-terraform:latest` image. See
`21-core-curriculum-completion.md` for the full implementation report and
`24-task005-test-report.md` for test evidence.

**Advanced wave: 0 / 15 shipped, 15 / 15 designed.** TF-036–050 are
designed in `22-advanced-labs-design.md`, not implemented. Reaching 50
labs is the next wave's scope, not this task's.

## 2. The path from 35 to 50

| Range | Theme | Design doc | Status |
|---|---|---|---|
| TF-036–045 | Production incident troubleshooting (10 labs) | `22-advanced-labs-design.md` §1 | Designed |
| TF-046–050 | Independent technical interview challenges (5 labs) | `22-advanced-labs-design.md` §2 | Designed |

Two labs in the advanced wave carry a named, upfront capability question
rather than a silent discovery mid-implementation (the same discipline
this track applied to TF-007/015's module-addressing gap and TF-014's
provider-mirror gap in prior tasks):

- **TF-042** (workspace mix-up) needs workspace-scoped state reading —
  not present in the verifier today. This is a bounded, additive
  extension (a `workspace` field alongside the existing `module` field on
  state-reading requirement types), not a new requirement family.
- **TF-043** (lock-file mismatch) needs no new capability — a
  multi-platform `.terraform.lock.hcl` is still a plain text file,
  readable with the existing `file_content` primitive.

Every other TF-036–050 entry is buildable with requirement types that
already exist today, following the same "no new capability unless named
and justified" discipline this entire track has held to since
TF-EXPANSION-002.

## 3. Recommended order for the next wave

1. **TF-038, TF-039, TF-040, TF-041, TF-044** first — each reuses an
   existing requirement type with zero new capability, the same
   "buildable now" category the original 35-lab roadmap used for its
   fastest wins.
2. **TF-036, TF-037, TF-045** next — config-based or written-analysis
   labs, same pattern as TF-027/030/031, no new capability.
3. **TF-042** after a deliberate, reviewed decision on the workspace-
   scoped state extension (§2) — do not build it ad hoc inside a lab-
   content task, per this track's established precedent.
4. **TF-043** can slot in anywhere after TF-037 (both touch provider/
   version machinery) — no capability blocker.
5. **TF-046–050** last, as a batch — they are format exercises, not
   content exercises, and benefit from being designed and reviewed
   together once the incident-troubleshooting wave's conventions
   (written-diagnosis files, section-heading grading) are settled and
   consistent.

## 4. Certification coverage, forward-looking

`23-certification-coverage-matrix.md` shows domains 2 and 8 as the
thinnest in the current 35. Nothing in the TF-036–050 design directly
deepens domain 8 (still structurally capped by "no real HCP Terraform
account," per that document's §2) — a true fix for domain 8's depth would
mean a 51st-lab-and-beyond decision, not something this wave's 15 labs
were designed to solve. TF-049 (whiteboard-style systems design) is the
closest the advanced wave comes to domain 8/systems-architecture
territory, and it is explicitly framed as architecture reasoning, not
HCP Terraform mechanics.

## 5. What this document is not

Not a commitment to build all 15 in the next task, and not a claim that
50 is a hard ceiling — `22-advanced-labs-design.md` §4 already flags two
labs needing a capability decision before implementation, and a future
task may reasonably decide to build 8 of the 10 TF-036–045 labs and defer
the rest, the same way this task built 9 of the original roadmap's
remaining 10 (everything except none — this task closed the full list).
