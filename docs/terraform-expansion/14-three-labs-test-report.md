# Three-Lab Test Report — TF-EXPANSION-003

All commands below were actually run in this worktree on
`feat/terraform-labs-expansion`. Output is reproduced, not summarized from
memory. Nothing was committed, pushed, or deployed. Per the task's
instruction, test kinds are kept explicitly distinct:

- **Unit tests** — `parseTerraformState` and other pure functions, exercised
  indirectly through the fixture tests below (no new standalone unit test
  file was needed this pass; the Phase 1/3 parser work was TF-EXPANSION-002's).
- **Fixture-based verifier tests** — `verifyLab()`/`verifyRequirement()`
  run against embedded state/config strings. This is where positive and
  negative automated tests live, per-lab.
- **Live container tests** — the real `jumptotech/lab-terraform:latest`
  image, run as an isolated container, driven through init/apply, with the
  genuine resulting files pulled out and graded by the real verifier.
- **Full student-facing end-to-end tests** — session creation through the
  web API, terminal attach, the submit-for-grading HTTP endpoint. **Not
  performed this pass** — see §5 for the exact reason.

## 1. Baseline (Phase 0)

```
$ pwd
/Users/aisalkyn/jtt-terraform-expansion
$ git branch --show-current
feat/terraform-labs-expansion
$ git status --short
 M labs/learning-paths/devops-engineer.yaml
 M services/lab-orchestrator/src/requirements.ts
 M services/verifier/src/handlers/terraform-config.ts
 M services/verifier/src/handlers/terraform.ts
 M services/verifier/src/registry.ts
 M services/verifier/src/sandbox-reader.ts
?? docs/terraform-expansion/
?? labs/terraform/tf-009-import-state/
?? services/verifier/test/terraform-module-aware-state.test.ts
?? services/verifier/test/terraform-module-exists-input.test.ts
?? services/verifier/test/terraform-resource-attribute-equals.test.ts
?? services/verifier/test/terraform-resource-lifecycle.test.ts
?? services/verifier/test/terraform-tf009-import-recovery.test.ts

$ npm run validate:labs
118 labs registered from 118 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings

$ npx vitest run --root services/verifier         # 2113 passed
$ npx vitest run --root services/lab-orchestrator # 1567 passed / 296 skipped
$ docker images jumptotech/lab-terraform:latest    # c670ba698602, built 2026-12-13
$ grep TERRAFORM_VERSION infrastructure/docker/sandbox-terraform.Dockerfile
ARG TERRAFORM_VERSION=1.9.8
```

Exactly TF-EXPANSION-002's end state — confirmed preserved before touching
anything. `origin/platform-terraform` was inspected read-only (`git show`)
for historical TF-007/008/010/009 content and setup fixtures; never
checked out or merged.

## 2. Fixture-based verifier tests — per lab

### TF-007

```
$ npx vitest run --root services/verifier test/terraform-tf007-modules.test.ts
 Test Files  1 passed (1)
      Tests  9 passed (9)
```

9 cases: the genuine reference-solution fixture passing all 20 of its own
requirements; a real root-level-duplicate cheat failing 16/20 (module
existence, module-scoped resource/attribute checks, output-reference
checks); a real single-module-only submission passing every ledger-scoped
check and failing every accounts-scoped one (proving one module call
cannot satisfy two different module-scoped requirement sets); a wrong-input
submission; a filename-only submission failing everything except the two
non-discriminating file checks; and a wrong-content-in-state case.

### TF-008

```
$ npx vitest run --root services/verifier test/terraform-tf008-lifecycle.test.ts
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

8 cases: the genuine reference-solution fixture passing every check;
`prevent_destroy = false` failing; a submission with no lifecycle blocks at
all failing all three lifecycle checks; a **commented-out** lifecycle block
failing (proves the real HCL lexer, not a text search); a lifecycle rule on
an unrelated resource failing to satisfy the real target's requirement;
`ignore_changes = all` failing the attributes-specific requirement; a
missing resource failing both its lifecycle and presence checks; a
filename-only submission failing everything except the one
non-discriminating file check.

### TF-010

```
$ npx vitest run --root services/verifier test/terraform-tf010-troubleshooting.test.ts
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

8 cases: the genuine corrected-configuration fixture passing all 16
requirements; a real "delete the broken parts instead of fixing them"
submission failing 9/16, including the hardcoded-output check specifically;
a literal `settings_path` output failing its reference check even with the
right value and a real resource; wrong settings content failing; the audit
resource moved to root (no `module:`) failing its module-scoped check;
missing `retention_days` failing; a filename-only submission failing
everything but the file-presence checks.

**Combined new fixture-based tests this task: 25** (9 + 8 + 8).

## 3. Live container tests — all three labs, real Docker sandbox

Per the task's instructions: distinct temporary container names
(`tf-exp003-tf007-test`, `tf-exp003-tf008-test`, `tf-exp003-tf010-test`),
the real `jumptotech/lab-terraform:latest` image (**not rebuilt** —
confirmed same image ID `c670ba698602` before and after), `--network none`,
run as the `student` user, offline provider mirror only, each container
removed after use.

### TF-007

```
$ docker run --rm -d --name tf-exp003-tf007-test --network none -u student -w /home/student jumptotech/lab-terraform:latest sleep 300
$ docker exec ... terraform version
Terraform v1.9.8
$ docker exec -w /home/student/terraform ... terraform init -input=false   # succeeds offline, baked-in mirror
$ docker exec -w /home/student/terraform ... terraform apply -auto-approve
Apply complete! Resources: 2 added, 0 changed, 0 destroyed.
accounts_manifest = "accounts-staging.json"
ledger_manifest   = "ledger-production.json"
```
Genuine applied files pulled out with `docker cp`, graded by the real
verifier: **TOTAL: 20 FAILED: 0**.

Incorrect submission (wrong `application_port`) applied in the same live
container, pulled out, graded: **TOTAL: 20 FAILED: 2** — exactly the two
checks that should fail (`application_port` input check, and the
resulting manifest's content check), no collateral failures.

### TF-008

```
$ docker run --rm -d --name tf-exp003-tf008-test ...
$ docker exec ... terraform apply -auto-approve    # starter, no lifecycle yet
Apply complete! Resources: 3 added, 0 changed, 0 destroyed.
$ docker cp (reference main.tf with lifecycle blocks) ...
$ docker exec ... terraform apply -auto-approve
Apply complete! Resources: 0 added, 0 changed, 0 destroyed.   # lifecycle-only change, no drift
$ docker exec ... terraform destroy -auto-approve
Error: Instance cannot be destroyed
  Resource local_file.audit_log has lifecycle.prevent_destroy set ...
```
`prevent_destroy` genuinely refused a real destroy inside the actual
production sandbox image (Terraform 1.9.8), not merely on the development
machine. Graded: **TOTAL: 9 FAILED: 0**.

Incorrect submission (no `prevent_destroy`, `ignore_changes = all`)
applied in the same container, graded: **TOTAL: 9 FAILED: 2** — exactly
the two settings that are actually wrong.

### TF-010

```
$ docker run --rm -d --name tf-exp003-tf010-test ...
$ docker cp (broken starter) ... && terraform init && terraform validate
Error: Invalid default value for variable
  default = "prod"   (a number is required)
```
The seeded fault genuinely blocks `validate` in the real sandbox CLI
(1.9.8), confirming the fault set works against the actual deployed
version, not only the 1.14.6 used to design it.

```
$ docker cp (corrected main.tf/variables.tf/outputs.tf) ... && terraform init && terraform validate
Success! The configuration is valid.
$ terraform apply -auto-approve
Apply complete! Resources: 3 added, 0 changed, 0 destroyed.
audit_policy_path = "audit-prod.json"
settings_path = "settings.json"
```
Graded: **TOTAL: 16 FAILED: 0**.

Incorrect submission (hardcoded `settings_path` output) applied in the
same container, graded: **TOTAL: 16 FAILED: 1** — exactly the one
reference check that should fail, with every genuinely-still-correct part
(the resource itself, the other output, file contents) still passing.

### Cleanup, confirmed

```
$ docker rm -f tf-exp003-tf007-test tf-exp003-tf008-test tf-exp003-tf010-test
$ docker ps -a | grep tf-exp003          →  (no output)
$ docker images jumptotech/lab-terraform:latest --format "{{.ID}} {{.CreatedAt}}"
c670ba698602   2026-12-13 01:10:58 -0600 CST     ← unchanged, confirming no rebuild
```
All temporary one-off grading harness files (`test/zz-live-check.test.ts`
and similar) were deleted after use and do not appear in `git status`.

## 4. Full regression, after all changes

```
$ npx vitest run --root services/verifier
 Test Files  107 passed (107)
      Tests  2138 passed (2138)

$ npx vitest run --root services/lab-orchestrator
 Test Files  84 passed | 22 skipped (106)
      Tests  1567 passed | 296 skipped (1863)

$ npm run validate:labs
121 labs registered from 121 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings

$ npm run typecheck --workspace=services/verifier        # clean
$ npm run typecheck --workspace=services/lab-orchestrator # clean
```

**Before → after:** verifier 2113 → 2138 (**+25, 0 regressions**).
Orchestrator unchanged at 1567/1567 — no orchestrator-level test file was
needed; the new labs are exercised through the verifier's
`verifyLab()`/`verifyRequirement()`, the same pattern every prior terraform
lab test already uses. Catalog 118 → **121 labs, 0 errors** — exactly the
task's target. Both workspaces typecheck clean before and after. No lint
script exists in this repository (confirmed in prior tasks' audits).

No test file was modified to make it pass — every new assertion is new.

## 5. Full student-facing end-to-end — not performed, exact reason

The live container tests in §3 exercise the **real sandbox image** and the
**real verifier code**, genuinely. They do not exercise the student-facing
web stack — session creation through the API, terminal attach, the
submit-for-grading HTTP endpoint, or the orchestrator's session lifecycle
and cleanup. Standing that stack up (api + orchestrator + terminal +
progress + a database) was judged unsafe to attempt alongside this
machine's other concurrent sessions, which share ports and containers —
the same judgment call made in TF-EXPANSION-002's test report, held to
consistently rather than attempted differently this time. This is the
honest, exact blocker the task asked to be reported rather than glossed
over.

## 6. Tests skipped, and exact reasons

- Orchestrator's 296 skipped tests are pre-existing integration tests
  gated behind `RUN_INTEGRATION_TESTS=1`, unrelated to this task's changes
  — unchanged count before and after.
- No lint run: no lint script exists in this repository.
- Full API-level student-workflow test: see §5.
