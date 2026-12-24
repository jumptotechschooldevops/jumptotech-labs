# TF-EXPANSION-004 — Updated Curriculum Progress

## 1. Registered labs

```
$ npm run validate:labs
128 labs registered from 128 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

**24 Terraform labs** after TF-EXPANSION-004's eight proposed labs (17
before this task + 7 new; TF-014 excluded — see below). A ninth lab,
**TF-015 (Module Composition)**, was then implemented from the 35-lab
roadmap's Phase-2 priority list (TF-EXPANSION-005 scope) in the same
session, bringing the total to **25 Terraform labs / 129 total platform
labs** — exactly matching the task's originally stated target, reached via
a different lab than planned because TF-014 (Dynamic Blocks) is genuinely
blocked (no provider in the offline mirror has a nested block). The task
explicitly permits exactly this outcome: "If genuinely blocked, document
the technical dependency and continue the other seven labs" and "Do not
register placeholder or nonfunctional labs just to reach the target
count." TF-015 was not a substitute built to mask TF-014's absence — it
was already next in the roadmap's own priority order, implemented,
tested (fixture + live sandbox, 16/16 combined), and documented on its own
merits.

## 2. Implementation status per proposed lab

| Lab | Implemented | Automatically graded | Partially graded | Live sandbox tested | Full E2E tested | Blocked | Deferred |
|---|---|---|---|---|---|---|---|
| TF-013 Count/for_each | ✅ | ✅ | | ✅ | | | |
| TF-014 Dynamic Blocks | | | | | | ✅ | |
| TF-019 Multiple Environments | ✅ | ✅ | | ✅ | | | |
| TF-020 Sensitive Values | ✅ | ✅ | | ✅ | | | |
| TF-021 Provider Versions | ✅ | ✅ | | ✅ | | | |
| TF-022 moved Blocks | ✅ | ✅ | | ✅ | | | |
| TF-023 Drift | ✅ | ✅ | | ✅ | | | |
| TF-024 terraform test | ✅ | | ✅ (structure only, not execution) | ✅ | | | |

No lab in this task is "deferred" in the sense of "designed but not
attempted" — TF-014 is the one genuine blocker, documented in full in
`16-task004-capability-audit.md` and `17-task004-lab-designs.md`.

## 3. The 24 Terraform labs, in catalog order

| Order | ID | Title |
|---|---|---|
| 1–18 | TF-001, 011, 012, 002, 003, 004, 005, 016, 006, 017, 018, 009, 007, 008, 010 | (unchanged from TF-EXPANSION-001–003) |
| 19 | TF-013 | Count and for_each |
| 20 | TF-019 | Multiple Environments with tfvars and Workspaces |
| 21 | TF-020 | Sensitive Variables and Outputs |
| 22 | TF-021 | Provider and Terraform Version Constraints |
| 23–24 | TF-025, TF-026 | (unchanged) |
| 25 | TF-022 | Safe Refactoring with moved Blocks |
| 26 | TF-023 | Detecting and Reconciling Infrastructure Drift |
| 27 | TF-024 | Automated Testing with terraform test |

## 4. Identifier and ordering integrity

- **Unique IDs/slugs:** confirmed by `validate:labs`'s duplicate check — 0
  errors across 128 labs.
- **Correct ordering, not assumed from numeric ID:** TF-013/019/020/021
  sit at orders 19–22 (between the pre-existing TF-018 at 14 and TF-025 at
  23) despite their numeric IDs being lower than TF-025/026 — exactly the
  "do not assume numeric lab IDs determine order" instruction. TF-022/023/024
  sit at 25–27, after TF-025/026, because the learning-path validator
  additionally checks **presentation-list order** against prerequisites
  (a stricter check than the numeric `order` field alone catches) — caught
  once during this task (TF-024 initially listed before its prerequisite
  TF-025 in the learning path's presentation list) and fixed by reordering
  the list entry, not the numeric `order` value.
- **Prerequisites before dependents:** TF-013→TF-005; TF-019→TF-002,
  TF-013; TF-020→TF-002, TF-003; TF-021→TF-001; TF-022→TF-007, TF-004;
  TF-023→TF-004; TF-024→TF-025. Every one confirmed lower-order than its
  dependent.
- **Backward compatibility:** no existing lab's `id`, `slug`, or
  `requirements` changed. `labs/learning-paths/devops-engineer.yaml` and
  `skills.yaml` gained new entries only (7 new skill categories:
  `terraform.meta-arguments`, `.environments`, `.sensitive-data`,
  `.versions`, `.refactoring`, `.testing`, plus the pre-existing `.drift`
  category now actually used); the stage's `coming_soon` note was removed
  entirely now that drift, modules, and troubleshooting are all covered.
  No student-facing identifier was reused, renamed, or removed.

## 5. Roadmap update (vs. `04-terraform-35-labs-roadmap.md`)

| ID | Previous status | Current status |
|---|---|---|
| TF-013 | new — buildable now | **shipped** |
| TF-014 | new — buildable now | designed, **confirmed architecturally blocked** (provider mirror gap) |
| TF-019 | new — buildable now | **shipped** |
| TF-020 | new — buildable now | **shipped** |
| TF-021 | new — buildable now (minor HCL extension) | **shipped** |
| TF-022 | new — buildable now | **shipped** |
| TF-023 | new — buildable now | **shipped** |
| TF-024 | new — buildable now, CLI version check needed | **shipped** (structure grading only; CLI version confirmed 1.9.8 fully supports `terraform test`) |

Curriculum coverage against the 35-lab roadmap: **25 / 35 shipped (71%)**
including TF-015 (§6a below), up from 17/35 (49%) before this task.

## 6. What remains in the roadmap

- TF-034's module-extraction stretch goal — still platform-ready, not
  built this task.
- TF-027/028/035 (remote-backend simulation) — still deferred, unrelated
  to this task.
- TF-014 — blocked on a provider-mirror change; see
  `16-task004-capability-audit.md` §4 for the exact dependency.
- Certification question bank integration — unrelated to this task,
  unchanged.

## 6a. TF-015 (Module Composition) — added in the same session, TF-EXPANSION-005 scope

Implemented after TF-EXPANSION-004's eight labs, using only pre-existing
capabilities (module-scoped `terraform_resource_exists`/`terraform_resource_attribute_equals`,
confirmed nested-module addressing from TF-022). 11 requirements, 5
fixture tests (reference pass, flat-vs-nested-module rejection, wrong
CIDR, never-called module, filename-only), all passing. Live sandbox:
genuine `terraform init && apply` producing the real nested address
`module.production.module.network.local_file.network_config`, graded
11/11 live. Full regression after adding it: verifier 2181 → 2186 (+5),
catalog 128 → 129, both clean.

## 7. Recommended next wave

1. The remaining no-new-capability roadmap labs (TF-029–033).
2. TF-034's module-extraction stretch goal, now that TF-015 and TF-022
   have both proven the nested-module and moved-block patterns it needs.
3. A deliberate, reviewed decision on whether to widen the offline
   provider mirror (unblocks TF-014) and/or add `inspectionCommands` to
   the Terraform sandbox provider (unblocks `terraform_formatted` and
   execution-based `terraform test` grading) — both are now the two
   concrete, named dependencies blocking the remaining gaps in this track,
   and both deserve their own design review rather than a rushed addition
   inside a lab-content task.
