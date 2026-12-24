# TF-008 — Terraform Resource Lifecycle

Instructor-only design document, same rules as `11-tf007-modules-lab.md`:
nothing below is in `lab.yaml` or seeded to the student sandbox.

## 1. Lab design

- **ID / slug:** `TF-008` / `tf-008-lifecycle`
- **Track / topic:** `terraform` / `lifecycle`
- **Difficulty / level:** intermediate / practice
- **Duration:** 45 minutes
- **Order:** 17 (after TF-005's order 10)
- **Prerequisites:** TF-005 (Multiple Resources and Dependencies)
- **Scenario:** three real incidents from the same root cause — an
  accidental destroy, a replacement that leaves a gap, a drift fight with
  an external process — reused from the task's own scenario, adapted to
  this platform's approved providers.

## 2. Learning objectives

- Explain Terraform's default behaviour when a resource must be replaced
- Protect a resource from accidental destruction with `prevent_destroy`
- Order a replacement safely with `create_before_destroy`
- Stop Terraform fighting an externally-managed value with `ignore_changes`
- Read a Terraform plan and recognise which lifecycle rule is in effect
- State the limits of what a lifecycle rule actually protects against

## 3. Why `hashicorp/null` was not used

The task explicitly allows it "unless separately authorized," and
authorization was not sought — the substitution investigated in
TF-EXPANSION-002 (`06-verifier-upgrade.md` §5) makes it unnecessary.
`random_pet.incident_watcher`'s `keepers` argument plays the identical role
`null_resource.config_watch`'s `triggers` played historically: a map with
no side effect, purely there to be the target of `ignore_changes`. No
Dockerfile or provider-mirror change was needed.

## 4. Reference solution

```hcl
variable "drill_marker" {
  type    = string
  default = "scheduled"
}

resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "audit trail opened for the compliance environment\n"
  lifecycle {
    prevent_destroy = true
  }
}

resource "random_pet" "release" {
  length    = 2
  separator = "-"
  lifecycle {
    create_before_destroy = true
  }
}

resource "random_pet" "incident_watcher" {
  length  = 1
  keepers = { drill_marker = var.drill_marker }
  lifecycle {
    ignore_changes = [keepers]
  }
}
```

## 5. Runtime verification (this is the part static grading cannot do)

Per the task's explicit instruction to separate static validation from
runtime behaviour, and to use genuine plan experiments rather than claim
proof from inspection alone, every rule was exercised for real — twice:
once on a development machine (Terraform 1.14.6) while designing the lab,
and again inside the actual sandbox image (1.9.8) as part of
`14-three-labs-test-report.md`'s live run. Summary (full transcripts in
that report):

- **`prevent_destroy`:** `terraform destroy` against the applied reference
  solution genuinely fails: `Error: Instance cannot be destroyed ... has
  lifecycle.prevent_destroy set`.
- **`create_before_destroy`:** forcing a replace (changing `random_pet.release`'s
  `length`) and reading the apply log shows `random_pet.release: Creating...`
  completing *before* `random_pet.release (deposed object ...): Destroying...`
  — the new instance exists before the old one is removed.
- **`ignore_changes`:** changing the `drill_marker` variable's default and
  running `plan` reports "No changes" with the rule present; removing the
  rule and running the identical change shows a genuine `must be replaced`
  proposal — proving the suppression is real, not merely "nothing happened
  to show a difference."

**What this does not establish:** that the automated grader re-verifies
this for every student submission. It reads the student's `lifecycle`
block and confirms it *asks* for the right behaviour; whether Terraform
*honours* that ask was proven once, for this lab's own design, by the
transcripts above — which is exactly the distinction `08-lifecycle-validation.md`
§5 states as a general limit of configuration-only verification.

## 6. Validation coverage

9 requirements: `terraform_initialized`; 3× `terraform_resource_lifecycle`
(one per setting); 3× `terraform_resource_exists` (state-based, proves the
resources are still applied, not merely configured); `file_exists` +
`file_content` on `audit.log`.

Negative behaviour confirmed by both the permanent fixture test
(`services/verifier/test/terraform-tf008-lifecycle.test.ts`, 8 cases) and a
real live-sandbox incorrect submission (missing `prevent_destroy`, broad
`ignore_changes = all`) in `14-three-labs-test-report.md`:

- Lifecycle keywords inside a comment do not pass (the real HCL lexer
  drops comments before building block structure — not a text-matching
  exclusion in the new code).
- A lifecycle setting on a different, unrelated resource does not satisfy
  a requirement naming this lab's actual resource.
- `ignore_changes = all` does not satisfy a requirement asking for
  `attributes: [keepers]` specifically — genuinely confirmed in the live
  sandbox, not only in a fixture.
- A filename-only submission (writing `audit.log` by hand) fails every
  state- and config-based check.

## 7. Known limitations

Identical to `08-lifecycle-validation.md` §5: configuration inspection
proves intent, not delivery. This lab's own task description asks the
student to run the destroy/plan experiments themselves for exactly this
reason — the platform cannot grade "did the destroy genuinely get
refused," only "does the configuration ask for it to be."

## 8. Interview questions (instructor reference)

1. **What is Terraform's `lifecycle` block, in one sentence?** A
   meta-argument nested inside a resource that changes *how* Terraform
   plans changes to it — never what gets created.
2. **What triggers a resource replacement by default?** A planned change to
   an argument Terraform cannot update in place (most arguments on most
   resource types) forces "destroy, then create" — the default order,
   which this lab's `create_before_destroy` exercise exists to override.
3. **How does `prevent_destroy` actually work, mechanically?** At plan
   time, if the plan would destroy a resource carrying
   `prevent_destroy = true`, Terraform raises a hard error before applying
   anything — it does not silently skip the destroy or warn and continue.
4. **What are `prevent_destroy`'s limitations?** It does not stop every
   kind of removal — `terraform state rm` drops the resource from state
   without touching the real object, bypassing it entirely, and someone
   with direct access to the underlying infrastructure can delete it
   outside Terraform altogether. It also does not survive the lifecycle
   block itself being deleted or commented out in a later change.
5. **When should `create_before_destroy` be used?** Whenever a replacement
   must never leave a gap — an identifier other systems reference, a
   certificate, a DNS record with dependents. Not universally: some
   resources cannot have two instances coexist (a fixed port, a uniquely
   named cloud resource), and forcing the new one to create first will
   simply fail if both can't exist at once.
6. **When should `ignore_changes` be used?** When something outside
   Terraform's control legitimately rewrites an attribute and the team has
   decided Terraform should not fight it — an autoscaler's instance count,
   a tag a different automated process manages. Never as a quick fix to
   stop a confusing diff without understanding why the diff exists.
7. **What are the risks of `ignore_changes`?** It can hide a genuine,
   unwanted drift just as easily as it suppresses a wanted one — Terraform
   has no way to distinguish "the drill process rewrote this on purpose"
   from "someone changed this by mistake and now Terraform will never flag
   it." `ignore_changes = all` is especially risky: it stops tracking
   everything about the resource, not just the one attribute that needed
   it.
8. **A resource was destroyed and nobody meant it to be — how do you
   investigate?** Read `terraform.tfstate.backup` (the pre-destroy state,
   if a destroy actually ran) and any CI/pipeline logs for the `plan`/`apply`
   that proposed it — the plan output names every destroy before it
   happens, so the proposal was visible to whoever ran it. Check whether
   `prevent_destroy` was ever set and later removed, and whether `-target`
   was used to scope an apply in a way that masked the full plan.

## 9. Common mistakes

- Putting the `lifecycle` block at the top level of the file instead of
  inside the resource it applies to — a validation error, not a silent
  no-op, and `terraform validate` catches it immediately.
- Writing `ignore_changes = ["keepers"]` (a quoted string) instead of
  `[keepers]` (a bare reference) — Terraform requires the bare form for
  this argument; a quoted string is a different, invalid value.
- Reaching for `ignore_changes = all` "to be safe" instead of naming the
  one attribute that actually needs it — this lab's grading, and the real
  operational risk described above, both specifically reject that
  shortcut.

## 10. Troubleshooting guidance

- `terraform destroy` still removes the audit log → the lifecycle block is
  probably inside a neighbouring resource, not `local_file.audit_log`
  itself; check the brace placement.
- A `create_before_destroy` resource errors on replace instead of
  reordering → some resource types cannot have two instances of a uniquely
  constrained value coexist; this does not apply to `random_pet`, so if it
  happens here, check for a stray duplicate resource block.

## 11. Cleanup instructions

Standard reset. No destructive operation in this lab reaches outside the
sandbox's own disposable `random_pet`/`local_file` resources.
