# TF-010 — Troubleshooting a Broken Configuration

Instructor-only design document, same rules as `11` and `12`: nothing
below is in `lab.yaml` or seeded to the student sandbox. The fault list in
particular must stay out of the student-facing `task.description` — that
field states goals ("the runbook must name the settings file by
reference"), never the diagnosis.

## 1. Lab design

- **ID / slug:** `TF-010` / `tf-010-troubleshooting`
- **Track / topic:** `terraform` / `troubleshooting`
- **Difficulty / level:** advanced / challenge
- **Duration:** 60 minutes
- **Order:** 18 (after TF-007's order 16)
- **Prerequisites:** TF-007 (Building a Reusable Module) — this lab's
  fixture uses a module, so the student needs to already recognise module
  addressing before being asked to debug one.
- **Scenario:** on-call engineer inheriting an unreviewed, broken change
  from an absent colleague — the task's own scenario, reused verbatim.

## 2. The five faults, and why each one was chosen

Not disclosed to students — this is the instructor answer key.

| # | Fault | Where | Terraform's actual error |
|---|---|---|---|
| 1 | Variable type incompatible with its own default | `variables.tf`: `environment` declared `type = number`, default `"prod"` (a string) | `Invalid default value for variable ... a number is required` |
| 2 | Invalid resource reference (typo) | `main.tf`: runbook's content reads `local_file.setting.filename` (missing the `s`) | `Reference to undeclared resource` |
| 3 | Missing required module argument | `main.tf`: `module "audit"` omits `retention_days`, which the module declares with no default | `Missing required argument` |
| 4 | Incorrect output / attribute reference | `outputs.tf`: `settings_path` reads `local_file.settings.not_a_real_attribute` | `Unsupported attribute` |
| 5 | Incorrect local expression (typo) | `main.tf`: `locals` block's `summary_line` reads `local.service_labels` (plural; the real local is `service_label`) | `Reference to undeclared local value` |

Each is a genuinely different Terraform error category, matching the
task's own example list (type error, broken reference, missing module
argument, bad attribute reference, bad local reference) rather than five
variations on one theme. None is a formatting issue — `terraform fmt`
would not find any of them, which is deliberate: `terraform_formatted` was
explicitly deferred in TF-EXPANSION-002 (needs a sandbox-provider
capability the Terraform provider does not currently declare — see
`06-verifier-upgrade.md` §4), so this lab was designed not to depend on it
at all, rather than working around the gap.

## 3. Progressive diagnosis, confirmed against the real CLI

Per the task's explicit instruction to select faults that work
consistently with the actual sandbox version and to verify students can
troubleshoot progressively, every fault above was fixed one at a time
against the real Terraform CLI (1.14.6 on the development machine; 1.9.8 in
the actual sandbox image — see `14-three-labs-test-report.md` for the
live-sandbox transcript) and the *next* error was confirmed to appear only
once the prior one was resolved:

```
$ terraform validate        # fault 1 only visible — type error blocks everything
Error: Invalid default value for variable
  default = "prod"   (a number is required)

# fix: type = string

$ terraform validate        # fault 3 now visible
Error: Missing required argument
  The argument "retention_days" is required

# fix: add retention_days = 30 to the module call

$ terraform validate        # faults 4 and 5 appear together — both are
                              # independent reference errors, surfaced in
                              # the same validation pass once the above
                              # two blocking issues are gone
Error: Reference to undeclared local value  (service_labels / service_label)
Error: Unsupported attribute                (not_a_real_attribute)

# fix both

$ terraform validate        # fault 2 now visible
Error: Reference to undeclared resource
  "local_file" "setting" has not been declared

# fix: local_file.settings.filename

$ terraform validate
Success! The configuration is valid.
```

This is the honest shape of the experience: Terraform's `validate` groups
independent errors from the same pass together rather than strictly one at
a time, so two of the five sometimes surface simultaneously once the
earlier blocking ones clear. The lab's hints describe this accurately
("fixing one is usually what reveals the next") rather than promising a
strict single-error-at-a-time sequence that wouldn't match what the
student actually sees.

## 4. Reference (corrected) solution

```hcl
# variables.tf
variable "service_name" { type = string }
variable "environment"  { type = string; default = "prod" }

# main.tf
locals {
  service_label = upper(var.service_name)
  summary_line  = "${local.service_label} is live"
}
resource "local_file" "settings" {
  filename = "settings.json"
  content  = jsonencode({ service = var.service_name, environment = var.environment })
}
resource "local_file" "runbook" {
  filename = "runbook.md"
  content  = "Runbook for ${local_file.settings.filename}\n${local.summary_line}\n"
}
module "audit" {
  source         = "./modules/audit"
  environment    = var.environment
  retention_days = 30
}

# outputs.tf
output "settings_path"     { value = local_file.settings.filename }
output "audit_policy_path" { value = module.audit.policy_path }
```

`terraform.tfvars` supplies `service_name = "ledger-api"` — seeded,
unchanged by the student, per the task's explicit "do not change what the
configuration is meant to produce."

## 5. Validation coverage

16 requirements, built entirely on primitives that existed before this
task (module-scoped `terraform_resource_exists`/`terraform_resource_attribute_equals`
from TF-EXPANSION-002, plus the pre-existing `terraform_module_input`,
`terraform_output_references`, `terraform_resource_references`):

- `terraform_initialized`
- Settings resource applied, with exact content (`terraform_resource_exists`
  + `terraform_resource_attribute_equals`)
- Runbook applied, and proven to *reference* the settings resource's
  filename rather than a typed-in string (`terraform_resource_references`)
- Runbook's rendered summary line present (`file_content`)
- Audit module given `retention_days = 30` (`terraform_module_input`)
- Audit module's resource applied, module-scoped, with exact content
  (`terraform_resource_exists` + `terraform_resource_attribute_equals`,
  both `module: module.audit`)
- Both outputs proven derived from the right resource/module, not typed in
  (`terraform_output_references`), and correct (`terraform_output_equals`)
- Files on disk (`file_exists`)

**Deleting instead of repairing fails:** a submission that deletes the
runbook and the audit module outright (keeping only the one resource that
was never broken) fails 9 of 16 checks, including both the resource-presence
and the output-reference checks for the deleted parts — proven in
`services/verifier/test/terraform-tf010-troubleshooting.test.ts` and, for
real, in the live sandbox (`14-three-labs-test-report.md`).

**Hardcoded outputs fail:** `output "audit_policy_path" { value = "audit-prod.json" }`
instead of `module.audit.policy_path` fails the one output-reference check
specifically, while every resource it would otherwise look identical to
still passes — proven the same way, including genuinely in the live
sandbox.

## 6. What was not done, and why

Per the task's explicit instruction: **nothing in this lab or its tests
claims `terraform fmt` or `terraform validate` were executed by the
grader.** The student-facing task asks them to be run manually, as a
realistic troubleshooting step; `terraform_formatted` remains deferred
(`06-verifier-upgrade.md` §4), and no requirement in this lab's `lab.yaml`
depends on it.

## 7. Interview questions (instructor reference, scenario-based)

1. **`terraform validate` reports one error, you fix it, and run it
   again — a completely different error appears that wasn't there before.
   Did your fix break something?** No — Terraform reports the first
   blocking problem it finds and stops; a fix that clears it lets parsing
   or type-checking proceed far enough to reach the next genuine problem,
   which was always there. This is the single most common point of
   confusion in real troubleshooting.
2. **An output comes back empty instead of erroring. What would you check
   first?** Whether the resource or module it references actually applied
   — an empty, non-erroring output usually means the referenced object
   exists in the configuration but has no value yet (not applied) or the
   attribute path is slightly wrong in a way Terraform's type system
   didn't catch.
3. **A module call fails with "Missing required argument" — what's your
   first move?** Open the module's own `variables.tf` and check which
   inputs have no `default`. Those are mandatory; the error names exactly
   which one is missing, and the fix is almost always in the *caller*, not
   the module.
4. **You see "Reference to undeclared resource." What are the two most
   likely causes?** A typo in the resource's label (as in this lab), or a
   genuine attempt to reference a resource that was deleted or renamed
   elsewhere without updating every place that referenced it.
5. **Terraform's error names a variable's default value as incompatible
   with its declared type. Why does this block *everything*, even
   unrelated resources?** Type-checking happens before planning, as part
   of loading the configuration as a whole — an invalid variable
   declaration means Terraform cannot even build a complete picture of
   what the configuration says, so nothing past that point can be
   evaluated yet.
6. **How do you tell a parse-level error apart from a reference error in
   the output?** A parse error names a line and a syntax complaint
   (unexpected token, unclosed block) before Terraform has any semantic
   model at all. A reference error names a specific symbol
   (`var.x`/`local.y`/`resource.z`) it could not resolve — the
   configuration parsed fine, but something it points at doesn't exist
   under that name.
7. **A teammate says "I'll just delete the broken module and hardcode the
   output" to unblock the pipeline today. What's wrong with that, beyond
   today?** It removes the actual infrastructure the module was managing
   (the audit policy, in this scenario) while leaving the output looking
   correct — the next person to read the output has no reason to suspect
   it's disconnected from anything real, and the policy itself silently
   stops existing.
8. **`terraform plan` after your fixes shows changes you didn't expect on
   a resource you didn't touch.** What's a likely explanation? An earlier
   fix (e.g., correcting a reference) changed what a *different* resource's
   argument evaluates to, because the two were connected through a
   reference the symptom didn't make obvious — read the diff's "forces
   replacement" / "will be updated" line to see which specific argument
   changed and trace it back.
9. **How would you confirm a fix is complete, beyond "the apply
   succeeded"?** Check the actual applied state and file contents against
   what the task specifies — a successful apply only proves Terraform
   could do *something* with the configuration, not that the something
   matches the intended outcome (settings.json with the right service
   name, the audit policy with the right retention period, and so on).
10. **The previous engineer is unavailable and left no notes. What do you
    document before closing this out, for the next person?** The root
    cause of each fault in plain language (not just the diff), which
    commands surfaced each one and in what order, and what you verified
    afterward (applied state, output values) — exactly the shape of this
    very document, which is the point: a troubleshooting exercise that
    doesn't end in a written account of what broke and why hasn't finished
    the job.

## 8. Common mistakes

- Trying to fix the *symptom* line Terraform reports rather than the
  actual cause — e.g., editing the module's `variables.tf` to add a
  default for `retention_days` instead of supplying it at the call site,
  which "fixes" the error but silently changes what retention period every
  future caller gets without saying so.
- Giving up on `validate` after the first fix and jumping straight to
  `apply`, missing that a second, independent error is still present.
- Renaming `local.service_labels` to match the typo instead of fixing the
  typo at the point of declaration.

## 9. Cleanup instructions

Standard reset. No destructive command is part of this lab — only `init`,
`validate`, `plan`, and `apply` on disposable local resources.
