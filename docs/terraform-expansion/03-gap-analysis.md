# Terraform Track — Gap Analysis

Read `01-current-state-audit.md` and `02-historical-branch-analysis.md` first;
this document turns their findings into decisions.

> **Status update, TF-EXPANSION-002:** backlog items #1 (generic attribute
> equality), #2 (module-aware state), and #3 (lifecycle handler) in §5 below
> are now **done**, not merely planned — see
> `docs/terraform-expansion/06-verifier-upgrade.md` onward for the
> implementation and its tests. Item #4 (null provider) turned out to be
> unnecessary once investigated (§2 and §6-upgrade §5). The historical
> sections below are left as originally written, since they correctly
> describe the state *this task started from*; each affected section now
> carries its own inline update note rather than being rewritten.

## 1. TF-005 / TF-006 — resolution

**Decision: no action. Keep current main's TF-005 and TF-006 unchanged.**

Both IDs exist on `origin/platform-terraform` with the same titles and
overlapping objectives. Current main's versions are a strict evolution —
same scenario, graded with the current semantic-reference primitives
(`terraform_resource_references`, checksum-derived proof) instead of the
historical attribute-equality checks. They are already shipped, tested (part
of the 124 orchestrator + 91 verifier tests confirmed green in
`05-recovery-test-report.md`), and live in the `devops-engineer` learning
path and in student progress records. There is no lab-identity conflict to
resolve, and no migration is needed — reverting to the historical content
would be a regression, not a recovery.

## 2. TF-007 (Modules) and TF-008 (Lifecycle) — not recovered this pass

**Decision: do not implement. Document as platform-capability gaps.**

Both are blocked on the same kind of problem: the verifier cannot read the
thing the lab needs to grade.

- **TF-007** needs to prove two separate calls of the same module each ran.
  `parseTerraformState()` (`services/verifier/src/sandbox-reader.ts:427-471`)
  discards the `module` key from every state entry before any handler sees
  it, so `local_file.app_manifest` inside `module.ledger` and inside
  `module.accounts` are indistinguishable to every existing check. Porting
  the lab's two per-module assertions verbatim would make both pass as soon
  as *either* module ran — weaker than useless, since it would look like
  real coverage while providing none.
- **TF-008** needs to read `prevent_destroy`, `create_before_destroy` and
  `ignore_changes` out of a resource's `lifecycle` block. No handler reads
  that block for those arguments. `terraform_resource_condition` exists but
  targets `precondition`/`postcondition`, a different feature entirely — it
  cannot be repurposed without changing what it means.
- Both also depend on the `hashicorp/null` provider (`null_resource`), which
  is **not in the sandbox's offline provider mirror**
  (`infrastructure/docker/sandbox-terraform.Dockerfile` only mirrors `local`
  and `random`). Even with verifier support, these labs would fail
  `terraform init` in the shipped sandbox image today — a second,
  independent blocker.

Building either properly means adding new requirement types and handlers
(module-path-aware resource addressing; a `terraform_resource_lifecycle`
handler reading the `lifecycle` block) plus extending the provider mirror.
That is platform engineering, not lab-content recovery, and doing it under
this task's "recovery" framing — quickly, without its own design review and
test suite — would risk exactly the half-finished, unverified state the task
explicitly warns against ("Do not claim a lab is functional unless it has
been tested successfully"). Both are carried into the Phase 3 roadmap as
prerequisite platform work (§5 below), ahead of the specific labs that need
them.

> **Update, TF-EXPANSION-002:** the platform work named above as a
> prerequisite is done. `terraform_resource_lifecycle` shipped
> (`08-lifecycle-validation.md`); module-path-aware resource addressing
> shipped (`07-module-state-support.md`); and the "extending the provider
> mirror" half turned out to be unnecessary — investigating TF-008's actual
> `null_resource` usage found it only ever needs the `triggers` map for
> `ignore_changes`, which `random_pet`/`random_integer`'s existing `keepers`
> argument already provides with no Dockerfile change (`06-verifier-upgrade.md`
> §5). TF-007 and TF-008 are now gated only on actually writing the labs
> (new curriculum content, out of scope for TF-EXPANSION-002) — see that
> task's final report §10 for the precise remaining checklist per lab.

## 3. TF-009 (Import State) — recovered and adapted

**Decision: recovered, adapted, implemented, and tested this pass.**

Shipped at `labs/terraform/tf-009-import-state/`, ID `TF-009`, order `15`,
added to the `devops-engineer` learning path as optional. Unlike TF-007/008,
this lab touches no module and no lifecycle block — its only blocker was the
missing generic attribute-equality check, which has a sound workaround:

| Historical check | Current-platform substitute |
|---|---|
| `terraform_state_contains random_integer.service_port` | `terraform_resource_exists` (same meaning — presence in state) |
| `terraform_resource_attribute … result equals 8443` | `terraform_output_equals imported_port == "8443"`, where the lab requires a new output `imported_port` that publishes `random_integer.service_port.result` |
| `terraform_resource_attribute … content equals "8443"` (on `local_file.port_record`) | `terraform_resource_references` requiring `port_record.content` to reference `random_integer.service_port.result` — this both proves the right value landed *and* proves it was derived rather than typed in, which the historical check could not distinguish on its own |
| `terraform_resource_attribute … min/max equals 8000/9000` | **Not reproduced — see residual gap below.** Partially mitigated by `terraform_resource_literal_absent` banning the literal `8443` anywhere in the resource's own arguments. |

### The residual gap, and why it shipped anyway

> **Resolved, TF-EXPANSION-002.** `terraform_resource_attribute_equals`
> shipped and TF-009's `lab.yaml` now grades `min`, `max`, and `result`
> exactly. The narrowed-range shortcut described below fails. Both the
> fixture-level and a genuine real-Docker-sandbox reproduction of the
> exploit are in `docs/terraform-expansion/10-verifier-test-report.md` §4,
> step 8. The rest of this section is kept as the historical record of why
> the gap was an acceptable, disclosed trade-off at the time — it is no
> longer the current state.

The historical lab closed one shortcut this adaptation cannot:
narrowing the declared range close to the known answer (e.g. `min = 8440`,
`max = 8450`) gives a student roughly a 1-in-11 chance per `apply` of landing
on 8443 without ever running `terraform import`. The original caught this by
asserting `min == 8000` and `max == 9000` exactly, which needs a generic
resource-attribute-equality primitive this platform does not have.

This was weighed against not shipping the lab at all, and shipping won,
because:

1. It is a narrow, documented gap, not a silent one — stated in the
   `lab.yaml` header, this document, and the test file.
2. The current platform already ships comparable, explicitly-accepted gaps
   on labs that are live today. TF-002's own header states: "a student who
   edits the defaults to 4 and false instead reaches the same state and is
   not caught — no requirement type reads a variable's default value."
   TF-009's gap is the same shape of trade-off, not a new category of risk.
3. The obvious, cheap version of the shortcut (writing `8443` directly) is
   closed by `terraform_resource_literal_absent`, which is exercised and
   confirmed failing in `05-recovery-test-report.md`.
4. Closing it fully is now a precisely-scoped, one-line platform
   enhancement — add a generic `terraform_resource_attribute_equals`
   requirement type — tracked in §5 rather than invented ad hoc under this
   lab.

### Certification-schema adaptation

The historical lab's `certification:` block used `objectives: [7a]` under a
`certification: TERRAFORM-ASSOCIATE-004` entry. Current main's
`certificationSchema` is `.strict()` and has no `objectives` field — only
`certification`, `relevant`, and free-form `domains`. The recovered lab
drops `objectives` and keeps `domains: ['7']`, matching the numeric-string
style already used by TF-016 (note: TF-001 uses a different, kebab-slug
style for the same field — see §4, a pre-existing inconsistency, not one
this recovery introduced).

The historical `review_questions:` field (linking a lab to TFQ-numbered exam
questions) also does not exist in the current schema and was dropped — there
is no question bank on current main for it to point at anyway (§4).

## 4. Study materials and certification questions — not integrated

**Decision: content inventoried in `02-historical-branch-analysis.md` §3;
not copied into the live tree.**

The 8 `questions/domain-*.yaml` files, 4 `study/tf-c0*.yaml` files, and
`certification-004.yaml` are solid, HashiCorp-sourced content. But nothing
on current main loads, serves, or renders a question bank or study unit for
any track — confirmed by exhaustive grep (`01-current-state-audit.md` §6).
Copying the files into `labs/terraform/` would add inert data with no
loader, no API route, no progress-tracking columns, and no frontend
component — a half-finished integration, which the task's own instructions
rule out ("No half-finished implementations"). The content is fully
preserved in `02-historical-branch-analysis.md` for the next wave to build
against; recreating it from the historical branch when that work starts is
a non-event because `origin/platform-terraform` is not going anywhere.

A smaller, additional finding: current labs already use two different
certification-domain vocabularies side by side (TF-001's kebab-case
`use-the-terraform-cli` vs. TF-016's numeric `'4'`). Standardizing this is a
prerequisite for building a coverage gate (`certification:terraform`, which
existed on the historical branch and does not exist on current main) — see
§5.

## 5. Platform-capability backlog (prerequisite to Phase 3)

In priority order, because several of the 35 proposed labs in
`04-terraform-35-labs-roadmap.md` depend on these:

1. ~~**Generic resource-attribute assertion**~~ — **DONE, TF-EXPANSION-002.**
   Shipped as `terraform_resource_attribute_equals`; see
   `docs/terraform-expansion/06-verifier-upgrade.md` §2.
2. ~~**Module-aware state addressing**~~ — **DONE, TF-EXPANSION-002.**
   `parseTerraformState()` now preserves `module`; `terraform_resource_exists`
   and the new attribute-equals check both accept an optional `module` field.
   See `docs/terraform-expansion/07-module-state-support.md`.
3. ~~**Lifecycle meta-argument handler**~~ — **DONE, TF-EXPANSION-002.**
   Shipped as `terraform_resource_lifecycle`. See
   `docs/terraform-expansion/08-lifecycle-validation.md`.
4. ~~**`null` provider added to the offline mirror**~~ — **RESOLVED AS
   UNNECESSARY, TF-EXPANSION-002.** TF-008's only `null_resource` use is its
   `triggers` map, for which `random_pet`/`random_integer`'s existing
   `keepers` argument is an educationally equivalent substitute already in
   the mirror. See `docs/terraform-expansion/06-verifier-upgrade.md` §5. The
   Dockerfile was not touched.
5. **Certification-domain vocabulary standardization** across existing
   labs, as a prerequisite to building any coverage-gate tooling.
6. **Remote-backend / state-locking simulation** — none of the 13 current
   labs exercise anything beyond the local backend (TF-026). The roadmap's
   remote-backend and state-locking topics need either a simulated
   backend the sandbox can run without real cloud credentials (e.g. a
   containerized local S3-compatible or Postgres-backed backend) or an
   explicit decision to teach those topics conceptually without a
   graded hands-on apply. Flagged for a decision in Phase 3 rather than
   resolved there.

None of this was implemented in this pass — Phase 2 produced one recovered
lab (TF-009) built entirely from existing primitives, and everything above
is scoped but deferred, per the instruction to stop before the next
development wave.
