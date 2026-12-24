# TF-EXPANSION-005B — Grading Improvements (Phase 2)

## 1. The instruction, read precisely

"Improve grading integrity for the nine identified labs with
student-editable evidence limitations. Do not weaken educational
requirements." This is read as: make genuine, bounded improvements where
they exist; where none does without either restructuring a lesson or
expanding the verifier's execution trust boundary (both explicitly
reviewed and rejected in `27-grading-integrity-review.md`), say so
precisely rather than force one.

## 2. A new, reusable capability: `terraform_resource_attribute_in_file`

**What it does.** Reads a resource's attribute from real Terraform state
— exactly the way `terraform_resource_attribute_equals` already does —
and confirms that value appears verbatim inside a separate,
student-exported file (a saved plan's JSON, in the cases below). Neither
side is executed; both are reads the verifier already performs
everywhere. Registered through the standard three-place pattern
(`requirements.ts` schema + provider map, a handler in
`services/verifier/src/handlers/terraform.ts`, wiring in
`services/verifier/src/registry.ts`) and fully typechecked.

**What it closes.** Before this check existed, a lab whose only evidence
for "this plan was genuinely produced by running the real command" was a
`file_content` substring match against *predictable, static* text — a
student could type a plausible-looking fake without ever running
anything. Where a resource's attribute is genuinely unpredictable (an id
Terraform itself generates), this check makes fabrication require
knowing a value nobody could know without having actually run `apply` —
not cryptographic proof (a student could still copy the real value out of
their own state file by hand into a fake transcript), but a substantially
higher bar than matching static text.

**Cross-validation, proven two ways.** Both the genuine case and the
fabrication case were proven real, twice:

1. **Fixture tests** (`terraform-tf022-moved-blocks.test.ts`): a genuine
   captured `terraform show -json` output (containing the real
   `random_pet` id in both `before` and `after`) passes; the identical
   fixture with the id string-replaced by a different, equally plausible
   pet name fails, with neither the real nor the fabricated value
   appearing in the failure's `detail` (PLATFORM-SEC).
2. **Live, through the real running platform**: a genuine TF-022 session
   was run end to end — flat resources applied, module-extracted with
   `moved` blocks, plan saved and exported — and passed. The exported
   `refactor-plan.json` was then overwritten, inside the same live
   sandbox, with every occurrence of the real pet name replaced by a
   fabricated one; re-grading through the real `/check` endpoint
   genuinely failed, citing exactly this check. The real file was
   restored and re-grading genuinely passed again.

**Applied to TF-022** this task (one new requirement, zero changes to the
lesson or the task text). TF-034 uses the identical "exported migration
plan" pattern but has no resource with a Terraform-generated
unpredictable value in its reference solution (`local_file` only) — a
genuine candidate for a future task that deliberately introduces one
(e.g., a `random_id` tag on the legacy resource), not something added
here without touching the lesson.

## 3. Per-lab assessment, all nine

| Lab | Natural unpredictable value? | Action this task | Reasoning |
|---|---|---|---|
| TF-011 | No — `local_file` content is static, task-specified text | Documented, not changed | Introducing randomness here would mean rewriting the lesson's own content, not improving its grading |
| TF-014 | No — plan-only, deterministic variable defaults | Documented, not changed | Same; also never applies, so there is no state-generated id to bind to at all |
| **TF-022** | **Yes — `random_pet.release_id`** | **Fixed: new cross-check added (§2)** | Natural fit, zero lesson change |
| TF-024 | No — module has no randomness | Documented, not changed | See `27-grading-integrity-review.md` for why verifier-triggered execution (the only way to fully close this one) was investigated and rejected |
| TF-028 | Yes — `terraform_data.slow_rollout`'s system-generated UUID `id` | Assessed, not implemented this task | The lock-conflict evidence (`lock-error.log`) is Terraform's own lock-acquisition error text, which structurally never mentions the *resource's* id — only the *lock's* id (itself real but unpredictable, and not independently recorded anywhere else the verifier could cross-check it against). No natural second artifact exists to bind the lock id to without adding a new file/requirement to the task, which was judged out of proportion for this pass |
| TF-029 | No — pipeline evidence is deterministic plan content | Documented, not changed | — |
| TF-030 | Yes — `terraform_data.deploy_note`'s UUID `id`, not currently logged | Assessed, not implemented this task | Would need the task to ask the student to also log `self.id`, a small but real lesson addition — judged a future-task candidate, not a quiet change here |
| TF-034 | No — `local_file` only | Documented, not changed | See above; a future task could add a `random_id` tag deliberately for this purpose |
| TF-035 | Yes — `terraform_data.slow_deploy`'s UUID `id` | Assessed, not implemented this task | Same reasoning as TF-028 |

**One of nine fixed with a new, reusable, fully tested capability. Three
more (TF-028, TF-030, TF-035) have a natural binding available and are
named as concrete next-task candidates, each requiring a small,
deliberate addition to the task's own instructions (not a silent
change) to log the resource's id somewhere checkable.** The remaining
five have no natural unpredictable value in their current design and
were not artificially given one.

## 4. What was not done, and stays not done

Verifier-triggered execution (the only route to provably-trusted, not
merely cross-validated, evidence) remains rejected for the reasons in
`27-grading-integrity-review.md` §3: it would require the verifier to be
the trigger for arbitrary student-authored command execution
(`local-exec` inside a `.tftest.hcl` run block, for instance), a
materially different security boundary than any check added this task.
Nothing in this phase weakens that boundary, adds an `inspectionCommands`
entry, or changes what the verifier is permitted to execute — zero, in
every case.

## 5. Regression

The new requirement type and its one application (TF-022) were
confirmed not to regress anything: full verifier suite 2249/2249 passing
(was 2247 before this task's two new TF-022 test cases), orchestrator
suite unchanged at 1569/1569, both workspaces typecheck clean,
`validate:labs` unchanged at 139/139 labs, 0 errors.
