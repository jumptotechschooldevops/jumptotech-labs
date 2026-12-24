# 37 — Instructor Guide: Production Incident Labs (TF-036–TF-045)

Per-lab answer keys and, where a lab asks for a written artifact, an
instructor reference version of that document. These are for instructors
grading beyond what the automatic checks cover (TF-045 especially — the
automatic checks grade structure, not the quality of the reasoning in the
prose) — not for students.

Phase 3 note, stated plainly and not to be lost in a future edit: **passing
every automatic check on a written artifact proves the required facts and
headings are present. It does not prove the student's reasoning is sound.**
A student could in principle satisfy every `file_content` check with
technically-present-but-shallow writing. The reference answers below are
what a strong answer looks like, for instructors doing the reasoning review
the automatic checks cannot do.

## TF-036 — Stuck Terraform Apply

**Diagnosis.** `healthy_rollout` takes ~3s and completes on its own.
`stuck_rollout` is wrapped in `timeout 5 ...` around a loop with no exit
condition — it never completes on its own; the sandbox's own `timeout`
bounds it from outside, not Terraform. The log line
"NEVER COMPLETED ON ITS OWN" is the tell.

**Reference `DIAGNOSIS.md`:**
> ## Which resource was genuinely stuck
> `terraform_data.stuck_rollout` — its provisioner never exits on its own;
> only the sandbox's own `timeout 5` wrapper stops it after 5 seconds.
>
> ## Which resource was only slow
> `terraform_data.healthy_rollout` — it runs `sleep 3` and then exits
> cleanly on its own; three seconds looks slow next to other labs, but it
> is not stuck.

## TF-037 — Provider Upgrade Breaks Plan

**Diagnosis.** `random = { version = "~> 4.0" }` has no match in the
offline mirror, which only carries 3.6.3. `terraform init` fails with "no
available releases match the given constraints" — a version-resolution
failure, not a missing-provider failure.

**Fix.** `version = "~> 3.6.0"` (or any constraint `3.6.3` satisfies).
Grading anchors to `"~> 3.6` specifically so the untouched `local`
provider's own, unrelated `~>` constraint can't produce a false pass.

## TF-038 — for_each Key Migration Failure

**Diagnosis.** The starter's `for_each` is keyed by list index
(`toset([for idx, name in list : tostring(idx)])`), over a 3-element list.
Removing `legacy-batch` from the list shifts every later element's index,
so Terraform plans to destroy and recreate `checkout-api` and
`inventory-api` even though neither actually changed.

**Fix.** Re-key by name (`toset(list)`), and add `moved` blocks mapping the
old index-keyed addresses to the new name-keyed ones for the two
survivors, so Terraform treats them as the same object renamed, not
destroyed and recreated.

## TF-039 — Duplicate Resource Address

**Diagnosis.** `network.tf` and `app.tf` each declare
`local_file.service_manifest`, one setting `region`, the other
`replicas`. `terraform validate` fails outright with "Duplicate resource
configuration" — this is a config-merge error, not a runtime one.

**Fix.** One block, in one file, carrying `region`, `replicas`, and
`service`. Reference content (confirmed via real `jsonencode`, alphabetical
key order):
`{"region":"eu-west-1","replicas":3,"service":"payments-api"}`.

## TF-040 — Terraform Dependency Cycle

**Diagnosis.** `local_file.primary` reads `local_file.secondary.filename`
directly, and `local_file.secondary` reads `local_file.primary.filename`
directly — `Error: Cycle: local_file.secondary, local_file.primary`.

**Fix.** Introduce `locals { pairing_id = "..." }` and have both resources
reference `local.pairing_id` instead of each other. Neither resource is
deleted; the relationship is routed through a shared value instead of
through each other.

## TF-041 — Sensitive Data Exposure

**Diagnosis.** `variable "database_password"` and
`output "database_password_output"` are both unmarked, so
`terraform apply` prints the (fictional, training-fixture) password in
plain CLI output.

**Fix.** `sensitive = true` on both the variable and the output
independently — each one separately controls CLI redaction.

**Reference `INCIDENT-NOTE.md`:**
> ## Exposure window
> The password has been printed to every `terraform apply`'s CLI output
> since this configuration was first written — anyone with access to CI
> logs or a terminal transcript from that window has already seen it in
> plaintext.
>
> ## What sensitive does not fix
> Marking a variable or output `sensitive` only stops the Terraform CLI
> from printing it. `terraform.tfstate` always stores every value in
> plaintext regardless of that flag — this fix does not make the state
> file safe to commit or share, and does not rotate the real credential
> this value stands in for.

## TF-042 — Wrong Workspace Deployment

**Diagnosis.** The `production` workspace's seeded state has
`environment = "staging"`, `replicas = 2` — the same values as the actual
`staging` workspace. The wrong `-var-file` was used on a past apply against
the wrong (or default) workspace.

**Fix.** `terraform workspace select production`, then
`terraform apply -var-file=environments/production.tfvars`, confirmed
against the `production.tfvars` values (`environment = "production"`,
`replicas = 6`) — without ever touching `staging`'s own state.

**Reference `PREVENTION.md`:**
> ## Preventive control
> A wrapper script around `terraform apply` that runs
> `terraform workspace show` first and refuses to continue unless it
> matches the environment name baked into the `-var-file` path being
> passed would have caught this before any wrong apply ran — turning a
> silent mismatch into a hard stop.

## TF-043 — Dependency Lock File Mismatch

**Diagnosis.** The committed `.terraform.lock.hcl` records an `h1:` hash
for `hashicorp/random` 3.6.3 that does not match this environment's actual
mirrored package — confirmed genuinely reproducible: `terraform init`
fails with "the current package ... doesn't match any of the checksums
previously recorded in the dependency lock file." This is a checksum
mismatch, not a missing-version error (contrast TF-037).

**Fix.** Delete `.terraform.lock.hcl` and run `terraform init` again, so
Terraform computes and records a fresh, genuinely-verified checksum. No
flag disables verification — the lock file is corrected, not bypassed.

## TF-044 — Silent Terraform Output Regression

**Diagnosis.** `manifest_replicas` reads
`jsondecode(local_file.service_manifest_v2.content).replica_count` — the
real JSON key is `replicas`, not `replica_count`. Because the whole
expression is wrapped in `try(..., 0)`, the typo'd lookup never errors; it
silently returns `0` on every apply. `manifest_path` is correct and
unaffected — only one of the two outputs regressed.

**Fix.** Correct the key to `replicas`. `try()` itself should stay — it is
a legitimate defensive read; the bug was the key it was told to read, not
the fact that the read is defensive.

## TF-045 — Terraform State Committed to Git

**Diagnosis.** No bug in Terraform's behavior — `terraform.tfstate`
contains a plaintext (fictional) `db_admin_password`, exactly as state
always stores every value, and this repository's `.gitignore` was never
updated to exclude it, so three commits (per `COMMIT-HISTORY.txt`) have
captured it.

**Fix.** Add `*.tfstate`, `*.tfstate.backup`, `.terraform/` to
`.gitignore` (stops *future* commits only), and write a complete
`INCIDENT-RESPONSE.md`.

**Reference `INCIDENT-RESPONSE.md`** (abridged — a full answer is longer):
> ## Incident summary
> `terraform.tfstate`, holding a plaintext database administrator
> credential, was committed to this repository three times because
> `.gitignore` never excluded Terraform's own state files.
>
> ## Business impact
> Every person with read access to this repository, and the CI runner
> that checks it out, has had access to the real credential this value
> stands in for, for as long as that commit has existed.
>
> ## Root cause
> Missing `.gitignore` entries for `*.tfstate` and `.terraform/` from the
> repository's creation onward.
>
> ## Credential rotation plan
> `db_admin_password` must be rotated at the real database immediately.
> The leaked value must never be reused, regardless of any git cleanup.
>
> ## State protection going forward
> `.gitignore` now excludes Terraform's state and working-directory
> files; longer term, this module should move to a remote backend with
> its own access control, so state never lives in the working tree (or
> the repository) at all.
>
> ## Why we do not rewrite history
> Rewriting history to remove the file from past commits does not undo
> exposure to anyone who already has an existing clone — their copy still
> has the old commits regardless of what the shared repository looks like
> afterward. History rewriting is treated here as a false sense of
> closure, not a real fix; rotating the credential is the actual fix.
>
> ## Communication plan
> Notify the security team and every other contributor with access to
> this repository that the credential must be treated as compromised, and
> confirm rotation has happened before closing the incident.

### A grading-integrity note specific to TF-045

The automatic checks require the literal section headings, the literal
credential name `db_admin_password`, the word "rotate", and the word
"cloned" (anchoring the history-rewriting section to a real, specific
reason rather than a generic "it's risky" dodge — confirmed rejected by
`services/verifier/test/terraform-tf045-state-committed-to-git.test.ts`'s
"vague, generic response rejected" case). A student who writes technically
correct section headings around shallow or copied-sounding reasoning will
still pass automatic grading. This is disclosed, not hidden: TF-045 is
classified **partial-automatic** for exactly this reason in
`36-production-incident-labs.md` and `40-updated-release-readiness.md`.
