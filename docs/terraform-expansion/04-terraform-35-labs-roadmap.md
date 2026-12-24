# Terraform Track — 35-Lab Curriculum Roadmap

This is a design document, not an implementation. Per the task's Phase 3/4
boundary, none of the labs listed as "new" below have been built — their
`lab.yaml`, fixtures, and tests do not exist yet. The one lab actually
implemented in this pass, TF-009, is documented in `03-gap-analysis.md` §3
and `05-recovery-test-report.md`.

## 1. Structure and numbering

35 total = **14 shipped today** (13 original + TF-009, recovered this pass)
+ **21 designed-but-not-built**, of which 3 reuse the historical IDs already
reserved for them (TF-007, TF-008, TF-010) and 18 are genuinely new IDs.

No ID or `order` collides with a shipped lab. IDs below 27 fill the existing
gaps in the current numbering (confirming the original author already
reserved this numbering scheme — see `01-current-state-audit.md` §2); IDs
27 and above are new.

> **Update, TF-EXPANSION-002:** every "blocked on module-aware state" /
> "blocked on lifecycle handler" annotation below (TF-007, TF-008, TF-010,
> TF-015, and TF-034's stretch goal) is now **resolved at the platform
> level** — see `docs/terraform-expansion/06-verifier-upgrade.md` through
> `08-lifecycle-validation.md`. These rows are left with their original
> wording below (the status column itself is updated) since the capsule
> descriptions still correctly describe each lab's design; only the
> blocking reason has changed. TF-EXPANSION-002's own final report §10
> gives the precise per-lab readiness checklist. No new lab content was
> written in TF-EXPANSION-002, per that task's explicit scope boundary.
>
> **Update, TF-EXPANSION-003:** TF-007, TF-008, and TF-010 are now
> **shipped** — implemented, tested (fixture-based and live-sandbox), and
> registered (17 Terraform labs, 121 total). See
> `docs/terraform-expansion/11-tf007-modules-lab.md` through
> `15-updated-curriculum-progress.md`. TF-015 and TF-034's module stretch
> goal remain platform-ready but not yet built — unaffected by this
> update.

| ID | Title | Topic | Status |
|---|---|---|---|
| TF-001 | Terraform Init, Plan & Apply | workflow | **shipped** |
| TF-002 | Variables and Input Values | variables | **shipped** |
| TF-003 | Outputs and Exposed Values | outputs | **shipped** |
| TF-004 | Terraform State | state | **shipped** |
| TF-005 | Multiple Resources and Dependencies | dependencies | **shipped** |
| TF-006 | Local Values and Data Sources | expressions | **shipped** |
| TF-007 | Building a Reusable Module | modules | **shipped (TF-EXPANSION-003)** |
| TF-008 | Resource Lifecycle Rules | lifecycle | **shipped (TF-EXPANSION-003)** |
| TF-009 | Importing Existing Resources | state | **shipped** (recovered, this pass) |
| TF-010 | Troubleshooting a Broken Configuration | troubleshooting | **shipped (TF-EXPANSION-003)** |
| TF-011 | Reading and Saving an Execution Plan | workflow | **shipped** |
| TF-012 | Destroying Infrastructure Safely | workflow | **shipped** |
| TF-013 | Count and for_each | meta-arguments | new — buildable now |
| TF-014 | Dynamic Blocks | expressions | new — buildable now |
| TF-015 | Module Composition: Calling a Module from a Module | modules | new — **platform-ready**, same resolution as TF-007 |
| TF-016 | Explicit Dependencies with depends_on | dependencies | **shipped** |
| TF-017 | Complex Types | types | **shipped** |
| TF-018 | Expressions and Functions | expressions | **shipped** |
| TF-019 | Multiple Environments with tfvars and Workspaces | environments | new — buildable now |
| TF-020 | Sensitive Variables, Outputs, and Ephemeral Values | sensitive-data | new — buildable now |
| TF-021 | Provider and Terraform Version Constraints | versions | new — buildable now |
| TF-022 | Refactoring Safely with moved Blocks | refactoring | new — buildable now |
| TF-023 | Detecting and Reconciling Infrastructure Drift | drift | new — buildable now |
| TF-024 | Automated Testing with terraform test | testing | new — buildable now, CLI version check needed |
| TF-025 | Custom Conditions | conditions | **shipped** |
| TF-026 | The Local Backend | backends | **shipped** |
| TF-027 | Remote Backends and State Sharing | backends | new — **blocked** on simulated remote backend (gap §5.6) |
| TF-028 | State Locking and Concurrent Apply Safety | state | new — **blocked** on simulated remote backend (gap §5.6) |
| TF-029 | Terraform in a CI/CD Pipeline | cicd | new — buildable now, reuse existing CI/CD sandbox provider |
| TF-030 | Provisioners, local-exec, and Why to Avoid Them | provisioners | new — buildable now |
| TF-031 | HCP Terraform and Remote Operations — Concepts | concepts | new — buildable now (no apply; graded on written analysis) |
| TF-032 | Capstone: Build a Three-Tier Local Environment | capstone | new — buildable now |
| TF-033 | Capstone: Diagnose and Ship Under Time Pressure | capstone | new — buildable now |
| TF-034 | Capstone: Refactor a Legacy Configuration | capstone | new — **platform-ready** (module-extraction stretch goal resolved TF-EXPANSION-002) |
| TF-035 | Capstone: On-Call Incident — Drift, Contention, and a Broken Pipeline | capstone | new — **blocked** on remote-backend simulation |

Topic coverage against the task's required list: fundamentals (TF-001),
variables/outputs (002/003), data sources/locals (006), count/for_each
(013), functions/expressions (006/018), conditional logic (018/025),
complex types (017), dynamic blocks (014), resource dependencies
(005/016), lifecycle (008), reusable modules (007/015), module I/O
(007/015), multiple environments (019), remote backend (027), state
locking (028), state management/recovery (004/009), import (009), drift
(023), moved blocks (022), sensitive data (003/020), provider version
constraints (021), testing (024), CI/CD (029), production troubleshooting
(010), interview challenges (032–035). Every required topic maps to at
least one lab.

## 2. Difficulty / time distribution (35 labs)

| Difficulty | Count | Labs |
|---|---|---|
| beginner | 7 | 001, 002, 003, 011, 012, 013, 019 |
| intermediate | 15 | 004, 005, 006, 014, 016, 017, 018, 020, 021, 022, 026, 029, 030, 031, 033 |
| advanced | 9 | 007, 008, 009, 010, 015, 023, 024, 027, 028 |
| expert/capstone | 4 | 032, 034, 035 (capstone), 025 (already advanced, kept as the track's custom-conditions peak before the capstones) |

Estimated total track time: ~24 hours (current 13 shipped labs already
average ~38 minutes; new labs are estimated in the same 30–60 minute band,
except capstones at 75–90 minutes).

## 3. Per-lab design capsules

Every lab below specifies: learning objectives, scenario, starter state,
validation approach (and whether it needs new platform capability), hints
strategy, and a sample interview question, per the task's required
elements. Two labs (TF-013, TF-032) are expanded to full depth as
exemplars; the rest are capsule-level, sized for a design review, not an
implementation hand-off — writing full `lab.yaml`/fixtures/tests for all 21
is explicitly deferred to the next wave.

### TF-013 — Count and for_each (full exemplar)

- **Objectives:** create N near-identical resources from one block with
  `count`; create resources keyed by a map or set with `for_each`; choose
  correctly between them; read `count.index` / `each.key` / `each.value`.
- **Scenario:** the platform team onboards three regional read replicas by
  copy-pasting a resource block three times, and one copy already has a
  stale argument. Replace the copies with one `count`-driven block, then
  redo the same onboarding with named services via `for_each`, because
  "the third one" is a bad index for anything you'll look up later.
- **Starter config:** `versions.tf` (local + random, already mirrored); a
  `main.tf` with the three hand-copied `local_file` blocks to delete.
- **Hands-on tasks:** (1) replace the three `local_file` copies with one
  `count = 3` block writing `replica-0.txt` .. `replica-2.txt`; (2) add a
  `for_each` block over a map variable `services = { ledger = {...}, auth =
  {...} }` writing one file per service keyed by name, not index.
- **Validation:** `terraform_resource_exists` for each expected address
  (`local_file.replica[0]`, `local_file.service["ledger"]`, etc. — state
  addressing for `count`/`for_each` instances already round-trips through
  the existing `name` field format Terraform itself produces, so no new
  handler is needed); `terraform_resource_literal_absent` to block
  hand-copied blocks disguised as a loop. **Buildable entirely on existing
  primitives.**
- **Hints:** graduated from "which meta-argument fits a list vs. a map" to
  the exact attribute syntax.
- **Expected result:** `terraform state list` shows one resource address
  per replica/service, not three independent resource blocks.
- **Interview question:** "When would you choose `for_each` over `count`,
  and what breaks in the plan if you use `count` and then remove the middle
  item from the list?" (answer: every later index shifts, and Terraform
  proposes destroying/recreating everything after the gap — the classic
  argument for `for_each` with stable keys).
- **Positive/negative tests planned:** a correct `count` + `for_each`
  solution; a copy-pasted-blocks "solution" that produces the same files
  without either meta-argument (must fail the literal-absent and
  resource-address checks); an incomplete one missing the `for_each` half.

### TF-032 — Capstone: Build a Three-Tier Local Environment (full exemplar)

- **Objectives:** compose variables, locals, data sources, dependencies,
  outputs and custom conditions learned across TF-001–026 into one
  configuration without new guidance on any individual feature.
- **Scenario:** stand up a simulated three-tier environment (config tier,
  app tier, audit tier) for a new internal tool, entirely with `local_file`
  / `random_*` resources standing in for real infrastructure — same
  pattern as every existing lab, scaled up.
- **Starter config:** only `versions.tf` — deliberately minimal, since the
  point is composition, not following a template.
- **Hands-on tasks:** declare typed variables for environment name and
  replica count; a `locals` block deriving a naming convention; build the
  three tiers with correct implicit dependencies; add a `check` block
  asserting the audit tier's retention setting; publish four outputs.
- **Validation:** entirely existing primitives
  (`terraform_variable_declared`, `terraform_resource_references`,
  `terraform_check_declared`, `terraform_output_equals`/`_references`) —
  this lab is a composition exercise, not a new-feature one, so it needs no
  new capability.
- **Hints:** deliberately sparser than a normal lab (level 1 only restates
  the three tiers; no level 3 "here is the code") — a capstone should make
  the student assemble prior labs' knowledge, not re-teach it.
- **Expected result:** a clean `terraform plan` with zero changes on a
  second run, three tiers correctly ordered, four outputs populated.
- **Interview question:** "Walk me through how you'd structure this as
  three separate Terraform configurations with shared remote state instead
  of one — what changes, and what new failure modes do you introduce?"
- **Positive/negative tests planned:** full correct solution; a solution
  with one tier's dependency inverted (should still apply, since
  `local_file` has no real ordering constraint — the check must therefore
  assert the *reference exists*, not just that the apply succeeded, which
  is exactly the existing `terraform_resource_references` design already
  proven out in TF-005/TF-016); a solution missing the `check` block.

### Remaining labs — capsule summaries

| ID | Objective (1 line) | Validation approach | New capability needed? |
|---|---|---|---|
| TF-014 Dynamic Blocks | Generate repeated nested blocks (e.g. multiple `provisioner`-free nested arguments) from a collection | `terraform_resource_references` + literal-absent on the generated attribute | No |
| TF-015 Module Composition | Call a module from inside another module (a "wrapper" module) | Needs module-path-aware addressing | **Yes — same gap as TF-007** |
| TF-019 Multiple Environments | One configuration, three `.tfvars` files, correct `-var-file` workflow; contrast with workspaces | `terraform_output_equals` per environment run (graded per-apply, not simultaneously) | No |
| TF-020 Sensitive Data & Ephemeral Values | Mark a variable/output sensitive; use a write-only argument (Terraform 1.11+, exam domain 4h) | Extend `terraform_sensitive_output`-style check (already exists per TF-003's pattern) to variables | No — reuses TF-003's pattern |
| TF-021 Version Constraints | Pin provider and Terraform CLI versions; understand `~>` vs exact pins; add a second provider alias | `terraform_variable_declared`-style static read of `required_providers`/`required_version` — needs a small new static-HCL reader, not a new verifier *category* | Minor — extend `hcl.ts` parsing, not a new requirement type |
| TF-022 moved Blocks | Rename a resource without destroy/recreate, using a `moved` block instead of `state mv` (TF-004 teaches the CLI way; this teaches the declarative way) | `terraform_state_absent`/`terraform_resource_exists` pairing, same pattern as TF-004 | No |
| TF-023 Drift Detection | Apply, then simulate drift by editing a managed file by hand, then `terraform plan` and reconcile | `terraform_resource_exists` + a plan-artifact check (pattern already used by TF-011) | No |
| TF-024 terraform test | Write a `.tftest.hcl` file and run `terraform test` | File-content checks on the test file + state-based checks on its effects | No — confirm sandbox CLI ≥ 1.6 first |
| TF-027 Remote Backends | Configure an S3-or-Postgres-compatible backend running in the sandbox, migrate state to it | Needs a real backend service reachable from the sandbox container | **Yes — gap §5.6** |
| TF-028 State Locking | Demonstrate a lock conflict between two concurrent `apply` runs | Needs the same simulated backend, plus the ability to run two sandbox processes concurrently | **Yes — gap §5.6, and a sandbox concurrency decision** |
| TF-029 CI/CD Integration | Wire `terraform fmt -check`, `validate`, and a saved plan into a scripted pipeline | Reuse the **existing** CI/CD lab provider already in the codebase (`services/verifier/test/cicd-*.test.ts`) rather than building a new one | No — integration work, not new capability |
| TF-030 Provisioners | Understand `local-exec`/`remote-exec` and why they are a last resort | Config-based checks only (no provisioner execution needed to teach the lesson) | No |
| TF-031 HCP Terraform Concepts | Compare local/CLI-driven workflows to remote execution, VCS-driven runs, and Sentinel/OPA policy checks | No apply — graded on a structured written-analysis file the student submits, `file_content` checks against required points covered | No |
| TF-033 Capstone: Diagnose Under Pressure | Timed troubleshooting capstone, non-module version of the TF-010 lesson | Same pattern as TF-010 but scoped to avoid module-addressing, so buildable today | No |
| TF-034 Capstone: Refactor Legacy Config | Combine `moved` blocks, state surgery, and (ideally) module extraction | Buildable without modules; the module-extraction stretch goal is blocked the same way as TF-007 | Partial |
| TF-035 Capstone: On-Call Incident | Synthesis of drift, locking, and a broken pipeline in one scenario | Needs the remote-backend simulation for the locking component | **Yes — gap §5.6** |

## 4. Labs requiring additional runtime capability — summary

Flagged per the task's explicit instruction to identify these clearly:

- **TF-007, TF-008, TF-010, TF-015, TF-034 (partial):** module-aware state
  addressing and/or a lifecycle-meta-argument handler (`03-gap-analysis.md`
  §5.1–3).
- **TF-008 (also):** `null` provider added to the offline mirror.
- **TF-021:** a small HCL-parsing extension (not a new verifier category —
  the smallest of the gaps).
- **TF-027, TF-028, TF-035:** a simulated remote backend reachable from the
  sandbox, with no real cloud account or billable resource — candidates are
  a containerized MinIO (S3-compatible) or a Postgres-backed backend, both
  already consistent with "local resources and isolated simulations" and
  "no real AWS credentials."
- **TF-024:** no new capability, but requires confirming the sandbox's
  pinned Terraform CLI version supports `terraform test` (1.6+) before
  design proceeds to implementation.

All other 15 of the 21 new labs are buildable on today's verifier
primitives with no platform change beyond ordinary lab authoring.

## 5. Recommended build order for the next wave

1. Platform capability #1 (generic attribute-equality check) — closes
   TF-009's residual gap retroactively and unblocks nothing new, so it's
   cheap and immediately valuable.
2. Platform capabilities #2–#4 (module-aware state, lifecycle handler,
   `null` provider in the mirror) as one body of work, since TF-007,
   TF-008, TF-010, TF-015, and part of TF-034 all depend on it.
3. Build the no-new-capability labs (TF-013, 014, 019–026 excl. 027/028,
   029–031, 032, 033) — 15 labs, zero platform risk, can start immediately
   in parallel with (2).
4. Decide and build the remote-backend simulation (§4), then TF-027, 028,
   035.
5. Certification/study-material integration (question bank loader, API,
   frontend, progress schema) as its own track of work — large enough to
   warrant its own design pass, not bundled into lab delivery.
