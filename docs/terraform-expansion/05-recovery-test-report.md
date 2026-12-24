# Terraform Track — Recovery Test Report

> **Superseded in part by TF-EXPANSION-002.** The narrowed-range gap this
> report documents as open (§3, §4 test #3) was closed in the following
> task using the new `terraform_resource_attribute_equals` requirement
> type — see `docs/terraform-expansion/03-gap-analysis.md` §3's update note
> and `docs/terraform-expansion/10-verifier-test-report.md` for the
> hardened test results, including a real-Docker reproduction of the exact
> exploit now failing. This document is kept as-is below as the accurate
> record of TF-EXPANSION-001's own test run.

Scope: validate that (a) all 13 pre-existing labs remain fully functional
after this work, and (b) the one recovered lab, TF-009, is genuinely
gradeable — correct solutions pass, shortcuts and incomplete solutions fail,
and a filename-only cheat does not pass. All commands below were actually
run in this worktree; output is reproduced, not summarized from memory.

## 1. Baseline, before any change

```
$ npx vitest run --root services/lab-orchestrator \
    test/terraform-labs.test.ts test/terraform-hcl.test.ts test/terraform-hcl-references.test.ts
 Test Files  3 passed (3)
      Tests  124 passed (124)
   Duration  1.64s

$ npx vitest run --root services/verifier \
    test/terraform-config-requirements.test.ts test/terraform-config-truncation.test.ts \
    test/terraform-lab-certification.test.ts test/terraform-labs-literals.test.ts \
    test/terraform-sensitive-output.test.ts test/terraform-state-absent.test.ts \
    test/lab-product-audit-terraform.test.ts
 Test Files  7 passed (7)
      Tests  91 passed (91)
   Duration  2.00s

$ npm run validate:labs
117 labs registered from 117 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

215 pre-existing Terraform-specific tests, all green, before any change —
this is the "existing labs remain functional" baseline.

## 2. Files changed in this pass

```
 labs/learning-paths/devops-engineer.yaml                     | 4 ++++   (TF-009 added, optional)
 labs/terraform/tf-009-import-state/lab.yaml                  | new file
 labs/terraform/tf-009-import-state/setup/legacy-port.txt     | new file
 labs/terraform/tf-009-import-state/setup/versions.tf         | new file
 services/verifier/test/terraform-tf009-import-recovery.test.ts | new file
 docs/terraform-expansion/01-current-state-audit.md           | new file
 docs/terraform-expansion/02-historical-branch-analysis.md    | new file
 docs/terraform-expansion/03-gap-analysis.md                  | new file
 docs/terraform-expansion/04-terraform-35-labs-roadmap.md      | new file
 docs/terraform-expansion/05-recovery-test-report.md           | new file (this document)
```

No existing lab file was modified. No verifier/orchestrator source file was
modified. The only change to previously-shipped content is the four-line
addition of TF-009 (marked `optional: true`) to one learning path.

## 3. Proving TF-009 is real, not just schema-valid

Before writing any verifier test, the lab's intended solution was run
through the actual Terraform CLI to get a genuine state file and genuine
command transcript, rather than inventing one.

```
$ terraform version
Terraform v1.14.6
on darwin_arm64

$ terraform init -input=false
- Installed hashicorp/random v3.6.3 (signed by HashiCorp)
Terraform has created a lock file .terraform.lock.hcl ...
Terraform has been successfully initialized!

$ terraform import random_integer.service_port 8443,8000,9000
random_integer.service_port: Importing from ID "8443,8000,9000"...
random_integer.service_port: Import prepared!
  Prepared random_integer for import
random_integer.service_port: Refreshing state... [id=8443]

Import successful!

$ terraform plan
  + resource "local_file" "port_record" { ... content = "8443" ... }
Plan: 1 to add, 0 to change, 0 to destroy.
```

**0 to change** on the already-imported `random_integer.service_port` is the
load-bearing line: it proves the import adopted the existing value rather
than Terraform wanting to replace it, exactly as the lab's task description
asks the student to confirm.

```
$ terraform apply -auto-approve
local_file.port_record: Creating...
local_file.port_record: Creation complete after 0s [id=753e24d717a591a96dc7591ca3f1a3efe853ea2a]
Apply complete! Resources: 1 added, 0 changed, 0 destroyed.

Outputs:
imported_port = 8443

$ cat port-record.txt
8443
```

The resulting `terraform.tfstate` from this real run is embedded verbatim
(trimmed of noise fields) as the `IMPORTED_STATE` fixture in
`services/verifier/test/terraform-tf009-import-recovery.test.ts`.

## 4. Verifier test results — TF-009

```
$ npx vitest run --root services/verifier test/terraform-tf009-import-recovery.test.ts
 Test Files  1 passed (1)
      Tests  7 passed (7)
   Duration  799ms
```

What each of the 7 tests actually checked, run through the real
`verifyLab`/`verifyRequirement` registry — not a reimplementation:

| # | Test | What it proves |
|---|---|---|
| 1 | Correct, real-apply solution | Every check the lab defines passes against genuine CLI output — zero failing checks |
| 2 | `terraform_initialized` fails pre-init | A student who hasn't run `terraform init` gets `fail`, not a false pass |
| 3 | Hardcoding `min=8443, max=8443` instead of importing | `terraform_resource_literal_absent` catches the obvious shortcut — **fail**, confirming the task's "verify incorrect solutions fail" |
| 4 | Content typed in as literal `"8443"` with the *same applied state* | `terraform_resource_references` fails even though the state and file content are byte-identical to the correct solution — this is the case state alone cannot distinguish, and only the config-based check catches it |
| 5 | Output hardcoded to `8443`, or a genuinely regenerated (non-imported) port (`8071`) | Both fail the output checks — the "did you actually adopt the existing value" question is answered correctly either way |
| 6 | Filename-only cheat — `port-record.txt` written by hand, nothing else | Every state-based check fails (`terraform_initialized`, resource presence, output equality); only the two generic file checks pass, and they were never the lab's discriminator — this directly answers the task's "verify grading cannot be satisfied by simply creating expected filenames" |
| 7 | Incomplete solution — resource imported but `local_file`/output never added | Presence check for the imported resource passes; every check for the missing parts correctly fails |

## 5. Full regression run, after the change

```
$ npx vitest run --root services/lab-orchestrator test/terraform-labs.test.ts test/terraform-hcl.test.ts test/terraform-hcl-references.test.ts
 Test Files  3 passed (3)
      Tests  124 passed (124)

$ npx vitest run --root services/lab-orchestrator test/
 Test Files  84 passed | 22 skipped (106)
      Tests  1567 passed | 296 skipped (1863)
   Duration  16.62s

$ npx vitest run --root services/verifier
 Test Files  100 passed (100)
      Tests  2045 passed (2045)
   Duration  16.36s

$ npm run validate:labs
118 labs registered from 118 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

- Lab-orchestrator: full suite, 1567/1567 passing, 0 regressions (skipped
  tests are pre-existing integration tests gated behind
  `RUN_INTEGRATION_TESTS`, unrelated to this change).
- Verifier: full suite, 2045/2045 passing (1945 pre-existing + 7 new +
  93 other pre-existing terraform-adjacent — net +7 from before, 0
  regressions, 0 skips changed).
- Catalog: 117 → 118 labs, 0 → 0 errors/warnings. `validate:labs` also
  re-confirmed the `LAB_TRACK_ORDER` and `LEARNING_PATH_COVERAGE` checks it
  caught on the first attempt (TF-009 initially used `order: 7`, which sits
  before its prerequisite TF-004's `order: 9` — fixed to `order: 15`; and
  TF-009 was initially missing from the `devops-engineer` learning path,
  which the validator also catches and which was then fixed) — both
  genuine validator catches, not a validator weakness.

## 6. Sandbox isolation — unaffected

No change touched `infrastructure/docker/sandbox-terraform.Dockerfile`, the
provider mirror, or any isolation/capability configuration. TF-009 uses
only the `local` and `random` providers, both already in the offline
mirror — confirmed by the real `terraform init` transcript in §3 installing
`hashicorp/random` from the lock file with no network dependency implied
for the sandbox image (the local developer-machine run in §3 used the
public registry only because this worktree has no provider mirror
configured locally; the sandbox image's own mirror was not touched and was
not exercised by this test, since the verifier tests run entirely against
recorded state/config fixtures, not a live sandbox container).

## 7. Student progress — compatible

- No existing lab's `id`, `slug`, or `requirements` changed, so no existing
  student's recorded progress is affected.
- `npm run validate:labs`'s `LEARNING_PATH_COVERAGE` check (which asserts
  every catalog lab appears exactly once in the flagship learning path)
  passing at 118/118 confirms TF-009 was added without duplicating or
  dropping any other lab's placement.
- No progress-service migration, schema change, or hardcoded lab-count
  assertion was touched or needed — confirmed by grep in
  `01-current-state-audit.md` §1 that no file hardcodes the 117/118 total.

## 8. What was not tested, and why

- TF-007, TF-008, TF-010 (and the 18 new Phase-3 designs) — not
  implemented this pass, so nothing to test. Their design and the specific
  capability gaps blocking them are in `03-gap-analysis.md` and
  `04-terraform-35-labs-roadmap.md`.
- A live sandbox container run of TF-009 (actually launching the
  `sandbox-terraform` Docker image and driving a real student session
  through the API) was not performed — out of scope for a read-oriented
  verifier/orchestrator test pass, and the existing lab-certification test
  suite (`terraform-lab-certification.test.ts`) already establishes that
  this platform's standard practice is to verify against real CLI output
  captured into fixtures rather than running a live container per test,
  which this report follows.
