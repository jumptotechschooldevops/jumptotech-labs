# Verifier Upgrade Test Report — TF-EXPANSION-002, Phase 8

All commands below were actually run in this worktree on
`feat/terraform-labs-expansion`. Output is reproduced, not summarized from
memory. Nothing was committed, pushed, or deployed.

## 1. Baseline (Phase 0, before any change)

```
$ git status --short
 M labs/learning-paths/devops-engineer.yaml
?? docs/terraform-expansion/
?? labs/terraform/tf-009-import-state/
?? services/verifier/test/terraform-tf009-import-recovery.test.ts
```
(Exactly TF-EXPANSION-001's end state — confirmed preserved before touching
anything.)

```
$ npx vitest run --root services/verifier
 Test Files  100 passed (100)
      Tests  2045 passed (2045)

$ npx vitest run --root services/lab-orchestrator
 Test Files  84 passed | 22 skipped (106)
      Tests  1567 passed | 296 skipped (1863)

$ npm run validate:labs
118 labs registered from 118 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings

$ npm run typecheck --workspace=services/verifier        # clean, no output
$ npm run typecheck --workspace=services/lab-orchestrator # clean, no output
```

## 2. New test suites added (Phases 1, 3, 4, 5)

```
$ npx vitest run --root services/verifier test/terraform-resource-attribute-equals.test.ts
 Test Files  1 passed (1)
      Tests  24 passed (24)

$ npx vitest run --root services/verifier test/terraform-module-aware-state.test.ts
 Test Files  1 passed (1)
      Tests  12 passed (12)

$ npx vitest run --root services/verifier test/terraform-resource-lifecycle.test.ts
 Test Files  1 passed (1)
      Tests  12 passed (12)

$ npx vitest run --root services/verifier test/terraform-module-exists-input.test.ts
 Test Files  1 passed (1)
      Tests  11 passed (11)

$ npx vitest run --root services/verifier test/terraform-tf009-import-recovery.test.ts
 Test Files  1 passed (1)
      Tests  16 passed (16)     # 7 from TF-EXPANSION-001 + 9 new Phase-2 hardening cases
```

**75 new tests**, all positive-and-negative paired per requirement type, as
required. (24 + 12 + 12 + 11 + 9 = 68 genuinely new assertions; the
remaining 7 in the last file are TF-EXPANSION-001's original suite, kept
and still passing unmodified against the hardened lab.)

## 3. Full regression, after all changes

```
$ npx vitest run --root services/verifier
 Test Files  104 passed (104)
      Tests  2113 passed (2113)
   Duration  13.06s

$ npx vitest run --root services/lab-orchestrator
 Test Files  84 passed | 22 skipped (106)
      Tests  1567 passed | 296 skipped (1863)
   Duration  11.68s

$ npm run validate:labs
118 labs registered from 118 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings

$ npm run typecheck --workspace=services/verifier        # clean, no output
$ npm run typecheck --workspace=services/lab-orchestrator # clean, no output
```

**Before → after:** verifier 2045 → 2113 (**+68, net new, 0 regressions**).
Orchestrator unchanged at 1567/1567 — this upgrade added no orchestrator
test files (the new requirement schemas are exercised through the
verifier's `verifyRequirement`/`verifyLab`, the same pattern every existing
terraform-config check already uses). Catalog unchanged at 118 labs, 0
errors. Both workspaces typecheck clean, both before and after — the
mapped-type registration architecture (`registry.ts`) would have failed the
build immediately on any missing handler, so a clean `tsc --noEmit` is
direct evidence every new requirement type is fully wired, not merely that
nothing crashed at runtime.

No lint script exists in this repository (confirmed in
`01-current-state-audit.md`'s predecessor audit and re-confirmed here) — so
"relevant lint checks" per the task's Phase 8 list resolves to "none exist
to run," not an omission.

## 4. Live sandbox integration test — TF-009

Docker was available (`docker info` succeeded; `jumptotech/lab-terraform:latest`,
image id `c670ba698602`, already built locally — **not rebuilt**, to avoid
clobbering the shared `:latest` tag other concurrent worktrees on this
machine depend on). The full student workflow was driven against a real,
isolated container of the actual sandbox image:

```
$ docker run --rm -d --name tf009-integration-test --network none \
    -u student -w /home/student jumptotech/lab-terraform:latest sleep 300
$ docker exec tf009-integration-test bash -c "whoami && pwd && terraform version"
student
/home/student
Terraform v1.9.8
on linux_arm64
```

1. **Start lab** — seeded `versions.tf` and `legacy-port.txt` (the lab's
   own `setup.files`) via `docker cp`, exactly as the orchestrator's
   provisioning step would.
2. **Initialize Terraform:**
   ```
   $ terraform init -input=false
   Terraform has been successfully initialized!
   ```
   Resolved entirely from the image's baked-in offline mirror — no network
   present in the container (`--network none`) and none needed.
3. **Import the resource:**
   ```
   $ terraform import random_integer.service_port 8443,8000,9000
   random_integer.service_port: Refreshing state... [id=8443]
   Import successful!
   ```
4. **Run plan:**
   ```
   $ terraform plan
   Plan: 1 to add, 0 to change, 0 to destroy.
   ```
   **0 to change** on the imported resource — the load-bearing proof the
   import adopted the existing value.
5. **Run apply:**
   ```
   $ terraform apply -auto-approve
   Apply complete! Resources: 1 added, 0 changed, 0 destroyed.
   Outputs:
   imported_port = 8443
   ```
6. **Submit for grading** — the genuine `terraform.tfstate`, `main.tf`,
   `port-record.txt`, `.terraform/`, and `.terraform.lock.hcl` produced
   *inside the container* were pulled out with `docker cp` and run through
   the real `verifyLab()` entry point (not a reimplementation, not a
   synthetic fixture) via a one-off vitest harness.
7. **Confirm successful grading:**
   ```
   TOTAL: 14 FAILED: 0
   ```
   All 14 of TF-009's checks passed against the genuinely-produced state,
   including all three new `terraform_resource_attribute_equals` checks
   (`min`, `max`, `result`).
8. **Confirm incorrect submissions fail** — reset the same live container
   (removed `terraform.tfstate`/`port-record.txt`) and applied the
   **narrowed-range cheat for real**, not simulated: `min = 8440, max = 8450`,
   no `terraform import` run at all:
   ```
   $ terraform apply -auto-approve
   random_integer.service_port: Creating...
   random_integer.service_port: Creation complete after 0s [id=8441]
   Apply complete! Resources: 2 added, 0 changed, 0 destroyed.
   imported_port = 8441
   ```
   Pulled that genuinely-produced state and graded it:
   ```
   TOTAL: 14 FAILED: 6
     [FAIL] The allowed range starts at exactly 8000
     [FAIL] The allowed range ends at exactly 9000
     [FAIL] The adopted result is exactly 8443
     [FAIL] The port record's content is exactly 8443
     [FAIL] The adopted port is 8443, not a freshly generated value
     [FAIL] port-record.txt carries the adopted port
   ```
   This is not a synthetic negative test — it is the literal exploit
   TF-EXPANSION-001 documented as an open, accepted gap, executed for real
   against the real sandbox image, and it now fails. This is the strongest
   evidence available that the narrowed-range hardening works, because
   nothing about the state was constructed by hand.
9. **Confirm cleanup:**
   ```
   $ docker rm -f tf009-integration-test
   $ docker ps -a | grep tf009   →  (no output — container fully removed)
   $ docker images jumptotech/lab-terraform:latest
   c670ba698602   2026-12-13 ...   ← unchanged image id, confirming no rebuild occurred
   ```
   The temporary one-off test file used to drive step 6/7's grading
   (`services/verifier/test/zz-tf009-live-sandbox-check.test.ts`) was
   deleted after use and does not appear in `git status`.

### What this integration test does, and does not, cover

This exercises the **real sandbox image** and the **real verifier code**
end to end, genuinely. It does **not** exercise the full student-facing web
stack — session creation through the API, terminal attach, the
submit-for-grading HTTP endpoint, or the orchestrator's own session
lifecycle and cleanup. That stack requires the api/orchestrator/progress
services and a database running together, which was judged out of scope to
stand up safely inside this task given other concurrent sessions share this
machine's ports and containers (per this project's own operating notes on
port collisions and parallel-session risk) — standing up a second,
colliding copy of that stack was not attempted. This is the exact, honest
blocker the task asked to be named rather than glossed over: **the
container + verifier integration is proven live; the full orchestrator
session API is not, in this pass.**

## 5. TypeScript / schema / catalog validation — summary

| Check | Before | After |
|---|---|---|
| `services/verifier` typecheck | clean | clean |
| `services/lab-orchestrator` typecheck | clean | clean |
| `npm run validate:labs` | 118 labs, 0 errors | 118 labs, 0 errors |
| Verifier test count | 2045 | 2113 (+68) |
| Orchestrator test count | 1567 passed / 296 skipped | unchanged |
| Lint | no script exists | no script exists |

No regression was found anywhere in this pass.
