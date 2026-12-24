# TF-007 — Building a Reusable Module

Instructor-only design document. Interview questions, the reference
solution, common mistakes, and troubleshooting guidance below are **not**
in `labs/terraform/tf-007-modules/lab.yaml`, and none of this file's
content is seeded into a student sandbox — only `setup/versions.tf` is
(declared in `lab.yaml`'s `setup.files`). The current lab schema
(`services/lab-orchestrator/src/lab-definition.ts`) has no field for
interview questions or instructor solutions, and the task's own
instruction is explicit: store them here instead of inventing a field.

## 1. Lab design

- **ID / slug:** `TF-007` / `tf-007-modules`
- **Track / topic:** `terraform` / `modules`
- **Difficulty / level:** intermediate / challenge
- **Duration:** 45 minutes
- **Order:** 16 (after TF-003 order 6 and TF-005 order 10 — both
  prerequisites must precede it; validated by `LAB_TRACK_ORDER`)
- **Prerequisites:** TF-003 (Outputs), TF-005 (Multiple Resources and
  Dependencies)
- **Scenario:** a fintech platform team (ledger + accounts services)
  reducing duplicated per-application Terraform into one reusable module —
  the task's own business scenario, reused verbatim.

## 2. Learning objectives (as shipped in `lab.yaml`)

- Structure a local module with its own variables, resources, and outputs
- Call the same module more than once with different inputs
- Read a module's output back into the root configuration
- Recognise a module-scoped resource address in Terraform state
- Explain why calling a module twice is not the same as writing its body twice

## 3. Technical implementation

Starter: only `versions.tf` (local provider, 2.5.2 — already in the offline
mirror). The student builds `modules/application/{variables.tf,main.tf,outputs.tf}`
and a root `main.tf` + `outputs.tf` from scratch, per the task description.

Reference solution (verified against real Terraform CLI 1.14.6 and the
actual sandbox image's CLI 1.9.8 — see `14-three-labs-test-report.md`):

```hcl
# modules/application/variables.tf
variable "application_name" { type = string }
variable "application_port" { type = number }
variable "environment"      { type = string; default = "production" }

# modules/application/main.tf
resource "local_file" "app_manifest" {
  filename = "${var.application_name}-${var.environment}.json"
  content = jsonencode({
    app         = var.application_name
    environment = var.environment
    port        = var.application_port
  })
}

# modules/application/outputs.tf
output "manifest_path" { value = local_file.app_manifest.filename }

# root main.tf
module "ledger" {
  source           = "./modules/application"
  application_name = "ledger"
  application_port = 8080
}
module "accounts" {
  source           = "./modules/application"
  application_name = "accounts"
  application_port = 8081
  environment      = "staging"
}

# root outputs.tf
output "ledger_manifest"   { value = module.ledger.manifest_path }
output "accounts_manifest" { value = module.accounts.manifest_path }
```

Applying this produces `ledger-production.json` and `accounts-staging.json`
— two different filenames by construction, satisfying "output files cannot
overwrite each other" without the lab needing to check for a collision
explicitly (the filename is derived from two inputs that always differ
between the two calls as specified).

## 4. Validation coverage

20 requirements in `lab.yaml`, built entirely from primitives that existed
before this task (no new verifier code was needed for TF-007 — everything
it needed shipped in TF-EXPANSION-002):

| What's graded | Requirement type | Module-scoped? |
|---|---|---|
| Both module calls exist, from the right source | `terraform_module_exists` ×2 | n/a (config, root-only) |
| Required inputs configured with the right values | `terraform_module_input` ×5 | n/a (config, root-only) |
| Both module-scoped resources applied | `terraform_resource_exists` ×2 | **yes** — `module: module.ledger` / `module.accounts` |
| Applied filename/content correct per call | `terraform_resource_attribute_equals` ×4 | **yes** |
| Outputs derived from the right module, not typed in | `terraform_output_references` ×2 | n/a (config) |
| Output values correct | `terraform_output_equals` ×2 | n/a (state) |
| Files on disk | `file_exists` ×2 | n/a |

**Why a root-level duplicate cannot pass:** every state-based requirement
names a `module:`. A root `local_file.app_manifest` has no `module` key at
all — itself a distinct value, not a wildcard — so it satisfies neither
module-scoped check. Proven directly in
`services/verifier/test/terraform-tf007-modules.test.ts` and
`14-three-labs-test-report.md`'s live-sandbox run.

**Why one module call cannot satisfy both requirement sets:** `module.ledger`
and `module.accounts` are different, exact addresses. A single module call,
however labelled, is exactly one address — it cannot simultaneously be
both. Proven the same way.

## 5. Known limitations

- Config-based checks (`terraform_module_exists`/`terraform_module_input`)
  only scan root-level `.tf` files (`terraformConfigPaths()` uses
  `maxDepth: 1`) — they cannot see inside `modules/application/*.tf`. This
  is not a gap for this lab: the module's own internal correctness is
  proven by the module-scoped *state* checks instead (if the module ignored
  its own inputs, the two calls' different required filenames/content
  couldn't both be satisfied).
- No check enforces the module's *internal* file layout
  (`variables.tf`/`main.tf`/`outputs.tf` as separate files) — only that the
  module, however organised, produces the right interface and result. This
  was a deliberate choice: the task's "suggested structure" is pedagogical
  guidance, not a graded requirement, consistent with this platform's
  existing practice of grading outcomes over file organisation.

## 6. Interview questions (instructor reference, not shown to students)

1. **What is a Terraform module?** A directory of `.tf` files with a
   defined interface — input variables in, output values out. Every
   Terraform configuration is a module; the one at the working directory
   root is the "root module."
2. **Root module vs. child module?** The root module is where
   `terraform apply` runs. A child module is anything called by a `module`
   block, from the root or from another child module (nesting). Variables
   and locals do not leak between them — a child module cannot read the
   root's `var.x` unless the root explicitly passes it in as an input.
3. **Why use reusable modules instead of copy-pasting blocks?** One
   definition instead of N near-identical copies that drift apart over
   time (this lab's own scenario — "when the manifest format changed last
   month, three of them were missed"). A bug fix or a new argument is
   written once and applies to every caller on their next `apply`.
4. **How do module inputs and outputs work?** Inputs are `variable` blocks
   inside the module, set by the caller as arguments on the `module` block.
   Outputs are `output` blocks inside the module, read by the caller as
   `module.<name>.<output>`. Neither crosses the module boundary
   automatically — everything is explicit.
5. **What does the `source` argument accept, local or remote?** A local
   path (must start with `./` or `../`), a Terraform Registry address
   (`<namespace>/<name>/<provider>`), or a handful of other URL-like forms
   (Git, S3, HTTP). This lab uses a local path; a registry module would also
   carry a `version` constraint, which a local path does not support
   (there's nothing to version — it's the same filesystem).
6. **How is a module's resource addressed in state?** `module.<call-name>.<resource_type>.<resource_name>`, nested arbitrarily deep for nested modules
   (`module.outer.module.inner.local_file.leaf`). Two calls of the same
   module produce two completely independent addresses — `terraform state
   list` after this lab's apply shows `module.ledger.local_file.app_manifest`
   and `module.accounts.local_file.app_manifest` as two separate entries,
   not one resource under two names.
7. **Local module vs. a module from the public registry — when would you
   choose each?** Local, for something specific to one codebase that isn't
   meant to be shared (this lab's case). Registry (or a private module
   registry), once the same pattern is needed across multiple
   repositories/teams and is worth versioning and documenting as a product
   in its own right.
8. **How would you safely refactor two duplicated resource blocks into a
   module, without destroying and recreating the resources?** Extract the
   module first, matching its resources' arguments exactly to what's
   already applied, then use `moved` blocks (Terraform 1.1+) or
   `terraform state mv` to tell Terraform the existing state now lives at
   the module-scoped address, before running `plan`. Skipping that step
   makes Terraform see the module's resource as new and the root-level one
   as orphaned — a destroy-and-recreate, exactly the kind of avoidable
   incident TF-008's own scenario is about.

## 7. Common mistakes

- Writing the module's body twice (copy-pasting the directory) instead of
  calling the same `source` twice — passes nothing, since the lab checks
  `source: ./modules/application` on both calls.
- Forgetting `terraform init` after adding the first `module` block —
  Terraform has to install even a local module before planning with it;
  the error is explicit but easy to skip past.
- Letting both calls share the same `environment` (both left at the
  default) — doesn't fail any single check, but does collapse the
  "different inputs" half of the lesson; the accounts call's explicit
  `environment = "staging"` override is what the lab actually grades for
  that reason.
- Reading a module's output as `module.ledger.app_manifest` instead of
  `module.ledger.manifest_path` — a reference to the resource name instead
  of the declared output name; fails with "Unsupported attribute."

## 8. Troubleshooting guidance (for a struggling student, instructor use)

- A root output comes out empty → check the module actually declares the
  output being read, and that the reference uses `module.<name>.<output>`.
- `terraform init` errors with "module not installed" → run `init` again;
  it is not automatic after editing `main.tf`.
- A module-scoped check fails even though `terraform apply` succeeded →
  almost always the `module:` address in the check implies nothing wrong
  with the student's work, but check `terraform state list` to see whether
  the resource landed at the expected `module.<name>.<type>.<name>` address
  — a typo'd module label still applies, just under the wrong name.

## 9. Cleanup instructions

Standard for this platform — no lab-specific cleanup is required beyond
what "Reset Lab" already does (clears the sandbox filesystem and reseeds
`setup.files`). No AWS resources, no external state, no credentials were
created.
