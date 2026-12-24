# TF-EXPANSION-005 — Test Report

> **Correction (TF-EXPANSION-005A audit).** TF-028 and TF-030 are
> described below as live-sandbox-tested with no caveats. That testing
> was genuine for their provisioner/lock-contention behavior, but never
> actually exercised their `terraform_initialized` requirement against
> the real verifier — only a fixture test did, and that fixture had
> fabricated a `.terraform.lock.hcl` file that a real `terraform init`
> against either lab's reference solution never produces. Both labs'
> reference solutions genuinely failed `terraform_initialized` when
> first graded through the real platform; both have been fixed (the
> requirement removed). See `29-end-to-end-validation.md` §4 for the
> full account. TF-014's "live-sandbox-tested" claim here is also
> narrower than it reads: it was tested only against the `tf014-dev`
> tag, never the shared `:latest` tag real students actually get — see
> `30-release-readiness.md` §2.

## 1. Summary

| Category | Result |
|---|---|
| New/changed fixture test files | 10 (`terraform-tf014-*`, `tf027`–`tf035`, plus the TF-024 upgrade) |
| New/changed fixture test cases | 58 new, 0 failing |
| Full verifier suite | 125 files, **2247 tests passed**, 0 failed |
| Full orchestrator suite | 84 files, **1567 passed** / 296 skipped (pre-existing skips, unrelated) |
| Typecheck, both workspaces | Clean |
| `npm run validate:labs` | **139 labs, 0 errors, 0 warnings** |
| Live-sandbox runs against `:latest` | 9 (TF-014 fuller design, TF-029, TF-030, TF-032, TF-033, TF-034, TF-028, TF-035, TF-024 upgrade) |
| Live-sandbox runs against a separate dev-tagged image | 1 (TF-014 simpler design, `tf014-dev`, pre-existing from investigation) |
| `jumptotech/lab-terraform:latest` image ID/date | Unchanged throughout (`c670ba698602`, 2026-12-13) |
| Commits made | 0 (working tree only, per instruction) |

## 2. Genuine-execution evidence, per lab

Every fixture below asserts against a plan/state/log excerpt that was
actually produced by running the real Terraform CLI — never hand-written
to match a handler's expectations. Where a lab is marked "live-tested,"
the same scenario was additionally run inside an actual, freshly started,
`--network none` container built from `jumptotech/lab-terraform:latest`
(or the TF-014-specific dev tag), confirming the sandbox's own bundled CLI
(1.9.8) behaves identically to the development machine's (1.14.6).

- **TF-014**: `terraform plan` genuinely succeeds (exit 0) with a
  provider `config_path` pointing at a nonexistent file; two dynamic
  blocks (default and custom iterator) expand into 3 real `env` and 2 real
  `volume_mount` entries, confirmed in the exported plan JSON both
  on-machine and inside `tf014-dev`.
- **TF-029**: `ci/pipeline.sh` genuinely runs `fmt -check`, `init`,
  `validate`, `plan -out`, `show -json` end to end, exit 0, inside
  `:latest` with `--network none`.
- **TF-030**: both a creation-time and a `when = destroy` `local-exec`
  provisioner genuinely execute on a real `terraform_data` resource;
  `apply` then `destroy`, both exit 0, both log lines genuinely appended.
- **TF-032**: full apply (4 resources, 1 check block) exit 0; a *second*
  `terraform plan -detailed-exitcode` genuinely reports "No changes," exit
  0 — proving the capstone's composition is stable, not merely applied
  once.
- **TF-033**: all four faults (type error, broken resource reference,
  broken local reference, bad output attribute) reproduced **in the exact
  same order** on both the dev machine and inside the actual sandbox CLI,
  ending in a clean apply.
- **TF-034**: the full sequence — apply the legacy starter (3 resources),
  `terraform state rm` the orphan (confirmed the real file survives, with
  its original content, untouched), module-extract the other two with
  `moved` blocks, `terraform init` to pick up the new module, a saved
  migration plan reporting "0 to add, 0 to change, 0 to destroy," apply —
  run live, exit 0 at every step.
- **TF-028**: two `terraform apply -auto-approve` processes started 0.5s
  apart against a `sleep 3` provisioner; the losing process's real stderr
  — "Error acquiring the state lock," a genuine Lock Info block — captured
  on both the dev machine and inside the actual sandbox, with CLI-version-
  specific details (1.14.6 vs. 1.9.8) differing only where expected.
- **TF-035**: the full three-part incident run live, in order — the
  broken pipeline genuinely fails ("No configuration files") before being
  fixed; drift genuinely created by hand-editing a file and genuinely
  detected/reconciled by the fixed pipeline; the lock conflict genuinely
  reproduced via `apply -replace` on the same `slow_deploy` resource used
  earlier in the same scenario.
- **TF-024 (upgrade)**: a real `terraform test -json` against the lab's
  reference `.tftest.hcl` (same five run-block names its existing
  structural checks already require) reports
  `"test_summary":{"status":"pass","passed":5,"failed":0,...}`, confirmed
  identically on the dev machine and inside `:latest`; a deliberately
  wrong assertion in the same file genuinely reports
  `"status":"fail","passed":4,"failed":1,...`.

## 3. Real bugs found and fixed during testing (not assumed, not deferred)

1. **TF-014's plan-evidence check used the wrong JSON shape.** The
   original requirement checked for the literal substring
   `'"action":"create"'` (singular key, string value) — genuine Terraform
   plan JSON writes `"actions":["create"]` (plural key, array value).
   Caught when the fixture test, built from an actually-captured plan,
   failed against the as-written requirement. Fixed in `lab.yaml` before
   shipping; re-confirmed against the real plan JSON from both the dev
   machine and `tf014-dev`.
2. **TF-030's original design asked for a contradictory final state.**
   An early draft required both `terraform_resource_exists` (applied) and
   `terraform_state_absent` (destroyed) for the same resource — impossible
   to satisfy simultaneously once the task's own instructions end with
   `terraform destroy`. Caught before any test was run, by re-reading the
   task flow; the `resource_exists` check was removed, since the on-disk
   log file already proves the provisioner ran.
3. **TF-030's task description specified deprecated HCL syntax.**
   `on_failure = "fail"` (quoted) produces a real deprecation warning on
   the sandbox's CLI (1.9.8) — caught during the live-sandbox run, not
   assumed from documentation. Fixed to the bare keyword `on_failure =
   fail` in the task description and hints.
4. **Six of this task's own new labs had wrong certification domain
   numbers.** Caught while building the certification coverage matrix
   (`23-certification-coverage-matrix.md`), cross-referencing against the
   canonical 37-objective structure in `09-certification-inventory.md`.
   TF-027, TF-028, TF-029, TF-031, TF-034, and TF-035 were corrected; see
   `21-core-curriculum-completion.md` §7 for the full list of
   before/after values.
5. **A "stuck lock requiring `force-unlock`" design was investigated and
   rejected before being written into any lab.** Confirmed by hand that
   killing a process mid-`apply` releases its OS-level `flock`
   immediately — a planted `.terraform.tfstate.lock.info` file with no
   real `flock` behind it blocks nothing. This is documented as a
   rejected approach, not shipped as a simulated lesson (see
   `21-core-curriculum-completion.md` §5).

## 4. What was not tested, and why

- **Full platform-stack integration testing** (a real API session
  end-to-end) was not attempted — consistent with every prior task in
  this track; it needs a running platform stack, not just the verifier
  and orchestrator unit/live-sandbox layers this report covers.
- **Concurrency timing sensitivity**: TF-028 and TF-035's lock-conflict
  steps depend on a real race (two processes started ~0.5s apart against
  a 3-second provisioner). This was run successfully every time it was
  attempted in this task, but a slower or more heavily loaded host could
  in principle let both processes finish without ever overlapping. The
  lab's own hints already address this ("if your first attempt doesn't
  produce a conflict... try starting them closer together"), and no
  instructor-side mitigation beyond that hint was added.

## 5. Cleanup confirmation

Every container created during this task (`tf014-dev-test`,
`tf029-livetest-*`, `tf030-livetest-*`, `tf032-livetest-*`,
`tf033-livetest-*`, `tf034-livetest-*`, `tf028-livetest-*`,
`tf035-livetest-*`, `tf024-livetest-*`) was removed with `docker rm -f`
immediately after its test completed. `docker images jumptotech/lab-terraform`
was checked before and after every session; `:latest`'s image ID
(`c670ba698602`) and creation date (2026-12-13) never changed.
