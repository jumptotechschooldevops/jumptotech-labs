# Updated Curriculum Progress — TF-EXPANSION-003

Read `04-terraform-35-labs-roadmap.md` first; this document reports the
state after implementing TF-007, TF-008, and TF-010 and updates that
roadmap's status column for the three rows that changed.

## 1. Registered labs

```
$ npm run validate:labs
121 labs registered from 121 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

**17 Terraform labs** (14 before this task + TF-007, TF-008, TF-010),
**121 total platform labs** (118 before this task + 3) — matching the
task's stated expected totals exactly.

## 2. The 17 Terraform labs, in catalog order

| Order | ID | Title | Status |
|---|---|---|---|
| 1 | TF-001 | Terraform Init, Plan & Apply | shipped (pre-existing) |
| 2 | TF-011 | Reading and Saving an Execution Plan | shipped (pre-existing) |
| 3 | TF-012 | Destroying Infrastructure Safely | shipped (pre-existing) |
| 5 | TF-002 | Variables and Input Values | shipped (pre-existing) |
| 6 | TF-003 | Outputs and Exposed Values | shipped (pre-existing) |
| 9 | TF-004 | Terraform State | shipped (pre-existing) |
| 10 | TF-005 | Multiple Resources and Dependencies | shipped (pre-existing) |
| 11 | TF-016 | Explicit Dependencies with depends_on | shipped (pre-existing) |
| 12 | TF-006 | Local Values and Data Sources | shipped (pre-existing) |
| 13 | TF-017 | Complex Types | shipped (pre-existing) |
| 14 | TF-018 | Expressions and Functions | shipped (pre-existing) |
| 15 | TF-009 | Importing Existing Resources | shipped (TF-EXPANSION-001) |
| **16** | **TF-007** | **Building a Reusable Module** | **shipped (this task)** |
| **17** | **TF-008** | **Resource Lifecycle Rules** | **shipped (this task)** |
| **18** | **TF-010** | **Troubleshooting a Broken Configuration** | **shipped (this task)** |
| 23 | TF-025 | Custom Conditions | shipped (pre-existing) |
| 24 | TF-026 | The Local Backend | shipped (pre-existing) |

## 3. Identifier and ordering integrity

- **Unique lab IDs / slugs:** confirmed by `validate:labs`'s own duplicate
  check — 0 errors.
- **Correct ordering:** `order: 16/17/18` for TF-007/008/010 place them
  after every one of their prerequisites' own `order` values (TF-003=6,
  TF-005=10, TF-007=16) — confirmed by the `LAB_TRACK_ORDER` validator,
  which rejected an earlier draft attempt during this task (see
  `14-three-labs-test-report.md`'s predecessor task's equivalent catch in
  TF-EXPANSION-001) before the final values were chosen correctly the
  first time this task.
- **Prerequisites appear before dependents:** TF-007 depends on TF-003,
  TF-005 (orders 6, 10 — both before 16); TF-008 depends on TF-005 (order
  10, before 17); TF-010 depends on TF-007 (order 16, before 18). All
  satisfied.
- **Learning-path coverage:** `devops-engineer.yaml` updated — all three
  new labs added to the `terraform` stage's `labs:` list (TF-007 required,
  TF-008 and TF-010 marked `optional: true`, consistent with this stage's
  existing convention for advanced/challenge-level labs). `LEARNING_PATH_COVERAGE`
  confirms every one of the 121 catalog labs appears exactly once.
- **Backward compatibility / student progress:** no existing lab's `id`,
  `slug`, or `requirements` changed. The only change to previously-shipped
  content is the `devops-engineer.yaml` learning-path file (3 new entries
  + one `coming_soon` text update from "no labs yet for modules, drift, or
  troubleshooting" to "no labs yet for infrastructure drift" — accurate
  now that two of the three gaps are filled). No student-facing identifier
  was reused, renamed, or removed.
- **Numeric ID is not ordering:** TF-007/008/009/010 sort after TF-018 and
  TF-025/026 in `order`, despite their lower numeric IDs — exactly the
  "do not assume numeric lab IDs determine order" instruction, already
  true of this catalog before this task (TF-009 at order 15, TF-016 at
  order 11) and preserved rather than "fixed" into numeric order.

## 4. Roadmap status update (vs. `04-terraform-35-labs-roadmap.md`)

| ID | Previous status | Current status |
|---|---|---|
| TF-007 | designed, platform-ready (TF-EXPANSION-002) | **shipped** |
| TF-008 | designed, platform-ready (TF-EXPANSION-002) | **shipped** |
| TF-010 | designed, platform-ready (TF-EXPANSION-002) | **shipped** |

Curriculum coverage against the 35-lab roadmap: **17 / 35 shipped (49%)**,
up from 14/35 (40%) before this task. TF-015 (Module Composition) and
TF-034's module-extraction stretch goal remain "platform-ready, not yet
built" — the same platform capability TF-007 used is available to them
too, but building them was outside this task's three-lab scope.

## 5. What TF-EXPANSION-003 did not touch

- No verifier/orchestrator source file was modified to implement these
  three labs — every requirement type they use (`terraform_module_exists`,
  `terraform_module_input`, `terraform_resource_lifecycle`,
  module-scoped `terraform_resource_exists`/`terraform_resource_attribute_equals`)
  already shipped in TF-EXPANSION-002. This task is pure curriculum content
  plus its tests.
- `terraform_formatted` remains deferred, unused by any of the three new
  labs by design (TF-010 §6 of `13-tf010-troubleshooting-lab.md`).
- The certification question bank remains unintegrated — out of scope,
  unchanged from TF-EXPANSION-002.
- The remote-backend simulation (TF-027/028/035) remains deferred —
  unrelated to this task's three labs.

## 6. Recommended next wave

Per `04-terraform-35-labs-roadmap.md`'s own build order and this task's
findings:

1. The 15 no-new-capability labs from the roadmap (TF-013, 014,
   019–024, 029–033) — zero platform risk, same as TF-007/008/010 just
   implemented.
2. TF-015 (Module Composition) — now platform-ready by the same
   capabilities TF-007 used; a natural next pick given TF-007's module
   patterns are fresh.
3. Decide and build the remote-backend simulation, then TF-027/028/035.
4. Certification/study-material integration, as its own dedicated task.
