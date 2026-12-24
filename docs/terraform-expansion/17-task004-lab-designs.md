# TF-EXPANSION-004 — Lab Designs (Instructor-Only)

Interview questions, reference solutions, common mistakes, troubleshooting
guidance, cleanup instructions, and success criteria for all eight
proposed labs. None of this content exists in any `lab.yaml` — the current
schema (`services/lab-orchestrator/src/lab-definition.ts`) has no field
for any of it, and the task's own instruction is explicit: store it here
instead of inventing an unsupported field. Nothing below is seeded into a
student sandbox.

---

## TF-013 — Count and for_each

**Success criteria:** `replica` has exactly 3 instances addressed
`[0]`–`[2]`; `app_config` has exactly 4 instances addressed by name; both
outputs match exactly; no student-written duplicate-resource workaround
satisfies the instance-count checks.

**Reference solution:** see `labs/terraform/tf-013-count-foreach/lab.yaml`'s
own header comment and `services/verifier/test/terraform-tf013-count-foreach.test.ts`
for the exact genuine fixture (produced by a real apply, CLI 1.14.6).

**Common mistakes:** writing `for_each = [var.applications]` (wrapping a
map in a list — a type error); using `count.index` inside a `for_each`
block or `each.key` inside a `count` block (neither exists there); leaving
`applications` as a single object instead of letting Terraform iterate it.

**Troubleshooting guidance:** if `terraform state list` shows `app_config`
only once, `for_each` was never set, or was set to something that is not
itself the map — check the resource block for a literal `for_each = var.applications` line, not a nested reference to it.

**Cleanup:** standard Reset Lab; no special cleanup.

**Interview questions:**

1. *What's the practical difference between `count` and `for_each`?*
   `count` numbers instances 0..N-1, positionally; `for_each` keys instances
   by a map key or set member, by identity. Removing the first element of a
   `count`-driven list shifts every following index, which Terraform reads
   as "destroy and recreate everything after the gap." Removing one key
   from a `for_each` map only touches that key.
2. *When would you prefer `count` over `for_each`?* When the instances are
   genuinely interchangeable and only the quantity matters — N identical
   worker nodes, for example — and you will never need to remove one from
   the middle of the list without expecting churn.
3. *What does `count.index` give you, and where is it valid?* The current
   0-based position, valid only inside the resource block that declared
   `count`.
4. *What do `each.key` and `each.value` give you?* `each.key` is the
   current map key (or, for a set, the member itself); `each.value` is
   that key's value. Both are valid only inside a `for_each` block.
5. *Can `for_each` take a list directly?* Only if converted to a set first
   (`toset(list)`) or restructured into a map — `for_each` needs values it
   can use as stable keys, and a plain list's positions are not stable in
   the way a map's keys are.
6. *What happens if two entries in a `for_each` map have the same key?*
   Impossible by construction — map keys are unique in HCL; the question
   usually means "what if I convert a list with duplicates to a set,"
   where duplicates silently collapse to one member.
7. *You have a `count = 3` resource and need to insert a new one in the
   middle. What's the safe way?* There typically isn't one without churn —
   this is exactly why `for_each` exists; the practical fix is usually
   migrating the resource to `for_each` with `moved` blocks (TF-022) so
   future insertions don't reorder anything.
8. *How would you address the second instance of a `for_each` resource
   named `app_config` keyed by `"backend"` from the CLI?*
   `terraform state show 'local_file.app_config["backend"]'` (quoting is
   required because of the brackets and the shell).

---

## TF-014 — Dynamic Blocks (blocked)

**Status: not implemented.** Confirmed architecturally blocked in
`16-task004-capability-audit.md` §4 — no provider in this sandbox's
offline mirror (`hashicorp/local`, `hashicorp/random`, builtin
`terraform_data`) declares any nested, repeatable block a `dynamic` block
could generate. `terraform providers schema -json` was read directly, for
all three, and every `block_types` entry was empty.

**What would unblock it:** adding a provider to the offline mirror whose
resources genuinely have nested blocks — the canonical teaching examples
are `aws_security_group`'s `ingress`/`egress` blocks or a Kubernetes
resource's container/volume blocks, neither available in this sandbox's
local/random-only provider set. This is the same class of change
TF-EXPANSION-002 and -003 already declined to make casually (widening a
sandbox's capability footprint needs its own review, not a rushed addition
mid-task) — it is a Dockerfile and provider-mirror change, and it was not
made here, consistent with "do not weaken sandbox isolation" and "do not
introduce external network access."

**What was deliberately not done instead:** no placeholder lab was
registered, and no simulated "dynamic JSON list" was substituted for a
real dynamic block — the task explicitly forbids exactly that
substitution ("do not pretend that generating a JSON list is equivalent
to generating dynamic nested blocks"), and this platform's `hcl.ts`
scanner could not distinguish a real dynamic block from a hand-written
JSON structure anyway, making any such substitute both educationally
dishonest and practically ungradable.

**Interview questions (design-only — this lab was not shipped, but the
questions were drafted so the next wave can use them once a suitable
provider is available):**

1. What is a `dynamic` block for, and when do you not need one?
2. What is the difference between resource `for_each` and a `dynamic`
   block's own `for_each`?
3. What does the `content` block inside a `dynamic` block do?
4. Can you nest two `dynamic` blocks? What's the `iterator` argument for?
5. What's the risk of using `dynamic` for something that only ever has 0
   or 1 instances?
6. How would you generate a variable number of `ingress` rules on an AWS
   security group from a list of ports?
7. Why can't `dynamic` generate top-level resource blocks, only nested
   ones?
8. What does Terraform do if a `dynamic` block's `for_each` is empty?

---

## TF-019 — Multiple Environments with tfvars and Workspaces

**Success criteria:** `dev`/`stage`/`prod` workspaces each independently
show the correct replica count, environment name, and port; the
same-workspace, different-tfvars failure mode is demonstrated in the
task's own narrative (not separately graded, since it leaves no artifact
to check — see Phase 2's instruction that a clean final state does not
need a redundant "I saw the problem" check when the final three-state
check already requires genuine independent applies).

**Reference solution and fixtures:** see
`services/verifier/test/terraform-tf019-multi-environment.test.ts`,
built from three genuine `terraform workspace new <env> && terraform apply
-var-file=environments/<env>.tfvars` runs (CLI 1.14.6), re-confirmed live
against the sandbox's 1.9.8.

**Common mistakes:** applying all three environments from the `default`
workspace with three different `-var-file`s, each overwriting the last —
exactly the failure the task's first half asks students to produce on
purpose; forgetting `terraform workspace select <env>` before a subsequent
apply and ending up applying `prod`'s vars inside `dev`'s workspace.

**Troubleshooting:** `terraform workspace list` shows every workspace that
exists; `terraform workspace show` shows which one is currently active. If
an environment's resource count looks wrong, the most common cause is
having applied the wrong `.tfvars` file while inside that workspace.

**Cleanup:** standard Reset Lab; the lab's own `terraform.tfstate.d/`
directories are cleared along with everything else.

**Interview questions:**

1. *Does a `.tfvars` file change which state Terraform uses?* No — it only
   changes the values Terraform applies against whatever state is
   currently selected.
2. *What does `terraform workspace new <name>` actually do?* Creates a new,
   empty state under `terraform.tfstate.d/<name>/` (for the local backend)
   and switches into it; it does not copy anything from the workspace you
   were in.
3. *Where does Terraform's variable definition precedence rank
   `-var-file`?* Higher than a variable's own `default`, lower than
   `-var` on the command line; multiple `-var-file`s apply in the order
   given, later ones overriding earlier ones for the same variable.
4. *What are the real limitations of Terraform workspaces for
   multi-environment setups?* All workspaces share one configuration and
   one backend; there's no way to point `prod` at a different backend
   entirely without separate root modules, and a mistake in which
   workspace is active is easy to make silently.
5. *When would you use separate root module directories instead of
   workspaces?* When environments need genuinely different backends,
   different provider configurations (e.g., different cloud accounts), or
   different approval processes — workspaces assume one backend and one
   set of credentials for everything.
6. *How do you tell which workspace you're about to apply against, right
   before running `terraform apply`?* `terraform workspace show`, every
   time, as a habit — the prompt alone can be misleading in a shared
   terminal.
7. *A teammate says tfvars files are "basically environments." What's
   wrong with that framing?* A `.tfvars` file is just a set of values; an
   environment additionally implies isolated state, and possibly isolated
   credentials and backend — tfvars alone provides none of that.
8. *How would you destroy only the `dev` environment without touching
   `stage` or `prod`?* `terraform workspace select dev && terraform destroy` — workspace selection scopes every subsequent command to that
   workspace's own state alone.

---

## TF-020 — Sensitive Variables and Outputs

**Success criteria:** `database_password` declared `sensitive = true`
with no default; `database_password_output` marked sensitive;
`service_name_output` correctly left unmarked; the service manifest
contains no trace of the password.

**Reference solution:** see `labs/terraform/tf-020-sensitive-values/lab.yaml`'s
header and `services/verifier/test/terraform-tf020-sensitive-values.test.ts`.
The real apply's CLI output was read directly: `database_password_output`
printed as `<sensitive>`; the state file was opened directly afterward and
the real plaintext training value was found there in full.

**Common mistakes:** marking the variable sensitive but not the output (or
vice versa) and assuming one implies the other; giving the password
variable a default "for convenience," which defeats the point of forcing
it to be supplied out-of-band; writing the password into a file via a
resource, which this lab's reference solution deliberately never does.

**Troubleshooting:** if `terraform apply` prompts for the password
interactively instead of failing cleanly, that's actually correct
behaviour for a variable with no default and no value supplied — supply
it with `-var`, a `.tfvars` file, or `TF_VAR_database_password`.

**Cleanup:** standard Reset Lab. The lab's own training value is fictional
and disposable; no real secret was ever involved.

**Interview questions:**

1. *What does marking a variable `sensitive = true` actually change?*
   Terraform redacts it from CLI plan/apply output and from any error
   message that would otherwise echo it; it does not encrypt it or keep it
   out of state.
2. *Does `sensitive = true` on an output protect its value in state?*
   No — state still contains the real value in plain text. This is the
   core thing this lab is built to make a student actually witness, not
   just read about.
3. *Why does Terraform propagate sensitivity automatically in some
   cases?* If a resource attribute or output is built from a sensitive
   value, the result is treated as sensitive too, by inference — so a
   forgotten `sensitive = true` on a derived output is sometimes covered
   anyway, though it's never safe to rely on that instead of marking it
   explicitly.
4. *How should Terraform state actually be protected, given sensitive
   values remain in it?* Access-controlled remote state with encryption at
   rest and in transit, and state access logged and restricted the same
   way a secrets manager's access would be — treating the state file
   itself as a credential store.
5. *What's the difference between a sensitive variable with no default and
   one with a default?* A default defeats the purpose if it's a real
   secret — anyone who can read the configuration file reads the default.
   No default forces the value to come from somewhere access-controlled
   separately (a `.tfvars` file excluded from version control, a secrets
   manager, an environment variable set by CI).
6. *Why not just use AWS Secrets Manager / Vault instead of a sensitive
   Terraform variable?* They solve different problems and are often used
   together — a secrets manager stores and rotates the secret; Terraform's
   `sensitive` flag only controls what the CLI prints while Terraform
   reads and uses whatever value it's given, from wherever that came from.
7. *Can a sensitive output still be read by something else, e.g. a CI
   pipeline?* Yes — `terraform output -json` includes the real value;
   `sensitive` only changes default human-facing display, not
   machine-readable access.
8. *A teammate asks why `terraform plan` didn't print the password even
   though they never marked anything sensitive. What's the most likely
   explanation?* It was inferred as sensitive because it flows from
   something else marked sensitive upstream — check the variable and any
   local value it passes through before assuming Terraform guessed.

---

## TF-021 — Provider and Terraform Version Constraints

**Success criteria:** `required_version` and `required_providers` both
declared with constraints the offline mirror can satisfy; the deliberately
incompatible version genuinely fails `init` in this sandbox.

**Reference solution and the genuine incompatible-constraint transcript:**
see `labs/terraform/tf-021-provider-versions/lab.yaml`'s header and
`19-task004-test-report.md` for the exact `terraform init` failure
(`hashicorp/local` 3.0.0 — "no available releases match the given
constraints").

**Common mistakes:** using an exact version (`version = "2.5.2"`) when the
lab asks for a pessimistic constraint; forgetting `required_version` goes
directly on the `terraform` block, not inside `required_providers`;
treating `.terraform.lock.hcl` as something to `.gitignore` (it should be
committed).

**Troubleshooting:** "no available releases match the given constraints"
with no network-related wording is this sandbox's own offline-mirror
behaviour, not a transient registry issue — narrowing the constraint to
match the mirror is the only fix available inside the sandbox.

**Cleanup:** standard Reset Lab.

**Interview questions:**

1. *What's the difference between `required_version` and
   `required_providers`'s own `version`?* `required_version` constrains
   the Terraform CLI binary itself; each entry in `required_providers`
   constrains that specific provider plugin.
2. *What does `~> 2.5` actually allow?* Any `2.5.x` release, but not
   `2.6.0` or `3.0.0` — the rightmost specified component is free to
   increase, nothing to its left is.
3. *Why pin an exact version instead of a range, ever?* When a known
   regression exists in a later release and the team needs a hard stop
   until it's fixed and verified — otherwise a range is almost always
   preferable for picking up patches.
4. *What problem does the dependency lock file solve that
   `required_providers` doesn't?* `required_providers` states an
   acceptable range; the lock file pins the *exact* version and checksum
   actually selected, so every teammate's `init` resolves identically
   until someone deliberately runs `-upgrade`.
5. *Should `.terraform.lock.hcl` be committed to version control?* Yes —
   it is what guarantees reproducible provider versions across machines
   and CI; not committing it defeats its purpose.
6. *What happens if two team members run `terraform init` with the same
   `required_providers` but different lock files?* Each resolves to
   whatever their own lock file pins (or, with none, whatever satisfies
   the constraint at that moment) — which is exactly the inconsistent-
   behaviour scenario this lab's own story describes.
7. *How do you deliberately move to a newer provider version?* `terraform
   init -upgrade`, then commit the updated lock file — a deliberate,
   reviewed action, not something that happens by accident.
8. *What's the risk of omitting `required_version` entirely?* Anyone's
   locally-installed Terraform CLI version applies the configuration,
   including one with behaviour changes the configuration was never
   tested against.

---

## TF-022 — Safe Refactoring with moved Blocks

**Success criteria:** `terraform plan` genuinely reports
"0 to add, 0 to change, 0 to destroy" for the migration; saved plan JSON
contains no `"create"`/`"delete"` actions; module-scoped addresses exist
with unchanged content; root addresses are genuinely gone.

**Reference solution and the genuine zero-destruction transcript:** see
`labs/terraform/tf-022-moved-blocks/lab.yaml`'s header and
`19-task004-test-report.md` — includes the real resource `id` values
before and after, unchanged, confirming identity preservation.

**Common mistakes:** changing an argument's value while moving a resource
into a module (forces a genuine replace, `moved` block notwithstanding);
writing `moved` blocks but never actually restructuring the configuration
(then the blocks refer to addresses that both still exist, which
Terraform treats as themselves ambiguous); forgetting `terraform init`
after adding the module call.

**Troubleshooting:** if `terraform plan` proposes any create/destroy
despite `moved` blocks being present, compare the module's resource
arguments character-for-character against the originals — any difference
is a genuine change, not something a `moved` block can paper over.

**Cleanup:** standard Reset Lab. `modules/application/` and the three
resources it ends up managing are all disposable local test fixtures.

**Interview questions:**

1. *What does a `moved` block actually do?* Tells Terraform that an
   address it previously tracked now refers to the same real-world object
   under a new address — nothing more; it does not touch configuration or
   infrastructure by itself.
2. *How is `moved` different from `terraform state mv`?* `moved` is
   declarative and lives in version control, applying automatically for
   every future `plan`/`apply` from anyone; `state mv` is a one-time,
   imperative CLI operation someone has to remember to run, and leaves no
   record for the next person.
3. *What happens if you forget a `moved` block after restructuring into a
   module?* Terraform sees the old address gone and the new one absent
   from state — it proposes destroying the old resource and creating a new
   one, which for most resource types means real data loss or downtime.
4. *Can a `moved` block cross module boundaries in either direction?*
   Yes — root to module, module to root, or module to a different module,
   as long as both addresses are expressed correctly.
5. *Why is `Plan: 0 to add, 0 to change, 0 to destroy` not, by itself,
   proof that no destruction happened during a migration?* The same final
   state is also reachable by deleting the old resources and creating new
   ones with coincidentally similar values — only the *sequence* (a single
   plan showing "has moved to," never create/destroy) proves it, which is
   why a saved plan matters more than the eventual state alone.
6. *How would you verify a `moved`-based refactor before merging it?* Save
   the plan (`-out=`), inspect it (`terraform show -json` or the plain
   text output) for zero creates/destroys and "has moved to" annotations,
   and only then apply exactly that saved plan.
7. *Does `moved` work for resources inside a module being refactored into
   a *different* module?* Yes, as long as the `moved` block correctly
   names both full addresses, including both modules' paths.
8. *What's a realistic reason a team would want to refactor without
   destruction, rather than just accepting a destroy-and-recreate?* Any
   resource whose identity other systems depend on — a database identifier,
   a DNS record with external references, a certificate already
   distributed to clients — where recreation means real downstream breakage,
   not just a few seconds of downtime.

---

## TF-023 — Detecting and Reconciling Infrastructure Drift

**Success criteria:** final applied state and file content match the
configuration exactly, after a genuine drift-then-reconcile cycle.

**Reference solution and the genuine drift transcript:** see
`labs/terraform/tf-023-drift/lab.yaml`'s header and
`19-task004-test-report.md` — includes the real `terraform plan` output
showing `local_file`'s drift reported as a full replace, not an in-place
update, and the real reconciliation apply restoring the correct content.

**Common mistakes:** editing `main.tf` instead of the applied file (that's
a configuration change, not drift); assuming every resource type reports
drift the same way `local_file` does (many cloud resources show an
in-place "will be updated" diff instead of a full replace).

**Troubleshooting:** if `terraform plan` reports no changes even after
editing the file, confirm the edit actually changed the *content*
Terraform computes a checksum from, not just whitespace Terraform's own
`jsonencode` would have produced identically either way.

**Cleanup:** standard Reset Lab.

**Interview questions:**

1. *What is infrastructure drift, in one sentence?* The real infrastructure
   no longer matches what Terraform's state says it should be, usually
   because something outside Terraform changed it.
2. *Why does `terraform plan` refresh state before comparing?* To read the
   *actual* current infrastructure, not just trust what was last recorded
   — refresh is what makes drift visible at all.
3. *Why did this lab's drift show as "will be created" rather than "will
   be updated"?* `local_file`'s own provider treats a content mismatch as
   "the object I'm tracking is gone," not as "something about it changed"
   — it has no update-in-place semantics for content, only full
   replacement.
4. *What's `-refresh-only` planning for, and how is it different from a
   normal plan?* It shows *only* what refresh would change in state,
   without proposing any configuration-driven changes — useful for
   reviewing drift in isolation before deciding how to react to it.
5. *What are the two ways to resolve drift, conceptually?* Reconcile
   infrastructure back to match the configuration (the usual choice, and
   what this lab does), or update the configuration to match the drifted
   reality, if the drift turns out to be the actually-correct state.
6. *Why shouldn't a team just ignore drift that "doesn't seem to matter"?*
   Unaddressed drift compounds — the next legitimate `apply` can propose
   confusing, large diffs that mix real intended changes with drift nobody
   explained, making review much harder.
7. *How would you investigate who or what caused a drift, after the fact?*
   Outside Terraform entirely — audit logs on the actual infrastructure
   platform, not anything Terraform itself records, since Terraform only
   ever sees the end state at refresh time, never the history of changes.
8. *Does a clean `terraform plan` after reconciliation prove drift was
   ever actually investigated?* No — it only proves the current state
   matches the configuration; it says nothing about whether anyone looked
   at what changed or why, which is exactly the limit this lab's own
   grading is explicit about.

---

## TF-024 — Automated Testing with terraform test

**Success criteria:** at least 5 `run` blocks; 3 genuinely meaningful
positive (`apply`) assertions referencing real resource/output values; 2
negative (`plan` + `expect_failures`) input-validation scenarios.

**Reference solution and the genuine terraform test transcript:** see
`labs/terraform/tf-024-terraform-test/lab.yaml`'s header and
`19-task004-test-report.md` — "Success! 5 passed, 0 failed" against the
real reference solution, and "Failure! 3 passed, 2 failed" against a
deliberately wrong assertion in the same file, both run for real (CLI
1.14.6 and again in the live sandbox, CLI 1.9.8).

**Common mistakes:** `condition = true` or any assertion that can never
fail regardless of the module's actual behaviour; forgetting `variables`
on a `run` block and getting a validation failure for the wrong reason
(missing required input, not the input under test); naming the wrong
object in `expect_failures` (it must name the variable or condition
actually expected to fail, not a resource).

**Troubleshooting:** if a "positive" run fails unexpectedly, check its own
`variables` block supplies values that satisfy *both* of the module's
validation rules — an unrelated validation failure is easy to mistake for
the assertion itself being wrong.

**Cleanup:** standard Reset Lab. `terraform test` manages its own
ephemeral apply/destroy cycle per run and leaves no lasting state.

**Interview questions:**

1. *What is `terraform test` for, in one sentence?* Running a module
   through real `plan`/`apply` cycles against assertions, as part of CI,
   before a change is trusted.
2. *What's the difference between `command = plan` and `command = apply`
   in a `run` block?* `plan`-based runs check a plan without ever creating
   real resources; `apply`-based runs actually create them (ephemerally,
   torn down afterward) so assertions can check genuinely applied values.
3. *What does `expect_failures` do?* Declares that a specific variable's
   validation (or a resource's precondition/postcondition) is expected to
   reject the given input — the run passes *because* it failed in exactly
   that expected way, not despite failing.
4. *Why use `command = plan` rather than `apply` for a negative,
   input-validation scenario?* There's nothing to apply — the point is
   that the plan itself should never be generated; forcing an apply for an
   intentionally-invalid input would just fail before reaching the
   assertion stage in a less informative way.
5. *What makes an assertion meaningless, even if it's syntactically
   valid?* One that references nothing about the actual resource or output
   under test — `condition = true` always passes and proves nothing about
   the module's behaviour.
6. *Can `terraform test` run against a configuration without any
   `validation` blocks?* Yes for positive assertions; `expect_failures`
   specifically needs something that can actually fail — a variable
   validation, or a resource pre/postcondition — to have anything to
   expect.
7. *How is a `.tftest.hcl` file's `variables` block different from the
   module's own variable defaults?* It overrides them for that specific
   `run` block only, without touching the module's actual defaults or
   affecting any other run.
8. *Your CI pipeline reports "Success!" from `terraform test`. Does that
   prove the module is production-ready?* No — it proves the assertions
   you wrote held for the scenarios you wrote; it says nothing about
   scenarios nobody thought to test, which is the same limit any test
   suite has, Terraform or otherwise.
