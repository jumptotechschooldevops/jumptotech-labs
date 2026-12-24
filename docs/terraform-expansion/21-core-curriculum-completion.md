# TF-EXPANSION-005 — Core Curriculum Completion (35/35)

> **Correction (TF-EXPANSION-005A audit).** §6 below claimed Priority 4
> ("trusted `terraform test` execution") was "resolved." It was not — the
> fix added was a student-writable `test-results.json` file the verifier
> reads as evidence, which a student can fabricate by hand without ever
> running `terraform test`. This is the same category of risk as every
> other exported-artifact check in this track (`plan.json`, `*.log`
> files), not a new, trusted execution path. TF-024 is correctly
> classified **partially automatically graded**, not resolved. See
> `27-grading-integrity-review.md` for the full analysis and
> `26-core-quality-audit.md` for the corrected per-lab grading
> classification across all 35 labs. §6 is left below unedited except for
> this notice, so the original (incorrect) claim remains visible rather
> than quietly rewritten.

## 1. Final counts

```
$ npm run validate:labs
139 labs registered from 139 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

**35 Terraform labs / 139 total platform labs** — both numbers match the
task's stated targets exactly. Before this task: 25 Terraform / 129 total.
Nine labs shipped this task: TF-014, TF-027, TF-028, TF-029, TF-030,
TF-031, TF-032, TF-033, TF-034, TF-035 is ten — the roadmap's full
remaining list, with none skipped and none faked to hit the count.

Commit `c6c6f533` (the stated baseline) is untouched; all of this work is
in the working tree, uncommitted, per the task's explicit restriction.

## 2. Implementation status, every lab this task touched

| Lab | Priority | Implemented | Fixture-tested | Live-sandbox-tested | Notes |
|---|---|---|---|---|---|
| TF-014 Dynamic Blocks | 2 | Yes | 5/5 | Yes (`:latest`, full 2-block design) | `hashicorp/kubernetes` added to the offline mirror for its real nested blocks; plan-only, never applied |
| TF-029 CI/CD Pipeline | 1 | Yes | 5/5 | Yes | Student-written-and-run pipeline script, reused saved-plan-JSON pattern |
| TF-030 Provisioners | 1 | Yes | 6/6 | Yes | Real local-exec on create and destroy via `terraform_data` |
| TF-031 Remote Ops Concepts | 1 | Yes | 6/6 | N/A (never executes anything) | Written analysis + syntax-only `cloud` block |
| TF-032 Capstone: Three-Tier | 1 | Yes | 5/5 | Yes (second plan: zero changes) | Roadmap's designated "full exemplar" |
| TF-033 Capstone: Under Pressure | 1 | Yes | 5/5 | Yes (all 4 faults reproduced in order) | Flat, no-module version of TF-010's lesson |
| TF-034 Capstone: Refactor Legacy | 1 | Yes | 6/6 | Yes (full sequence) | `moved` blocks + genuine `state rm` on an orphan no `moved` block can reach |
| TF-027 Remote Backends | 3 | Yes | 6/6 | N/A (never executes anything) | Written analysis + syntax-only `backend "s3"` block |
| TF-028 State Locking | 3 | Yes | 7/7 | Yes (genuine lock conflict, both dev CLI and sandbox) | Local backend + `sleep` provisioner, zero remote backend needed |
| TF-035 Capstone: On-Call Incident | 3 | Yes | 7/7 | Yes (full 3-part incident) | Broken pipeline + real drift + real lock conflict, composed |
| TF-024 terraform test (upgrade) | 4 | Yes | 9/9 (was 6/6) | Yes | Added genuine `terraform test -json` evidence requirements — no new capability |

**58 fixture test cases added, 0 failing.** **9 live-sandbox runs performed
against `jumptotech/lab-terraform:latest`, 0 against anything else** — the
shared image was never rebuilt or retagged; a separate dev-tagged image
(`tf014-dev`) was built only for TF-014's provider-mirror change and never
touches `:latest`.

## 3. Priority 1 — TF-029 through TF-034

Implemented in the order given, after TF-014 (judged the highest
technical-uncertainty item worth resolving first — see §4). Each capstone
(TF-032/033/034) was built and proven against the real CLI before being
written into `lab.yaml`, not designed first and tested after.

**TF-032** (full exemplar) particularly validated the roadmap's own
prediction: a second `terraform plan` after apply reported zero changes,
confirmed live in the sandbox.

**TF-034** deliberately avoided duplicating TF-022 (which already teaches
module-extraction-via-`moved`-blocks on its own). The differentiator — a
stale resource with no corresponding config block at all, which no
`moved` block can touch and which genuinely requires `terraform state rm`
— was confirmed for real: deleting its config block alone (without `state
rm`) was confirmed to plan a real destroy of the still-needed file;
`state rm` first was confirmed to leave the file untouched.

## 4. Priority 2 — TF-014 Dynamic Blocks, resolved

Blocked across three prior tasks (TF-EXPANSION-001, -002, -004): no
provider in the offline mirror (`hashicorp/local`, `hashicorp/random`,
builtin `terraform`) has any nested, repeatable block, confirmed each time
via `terraform providers schema -json`.

Resolved by:

1. Finding a real provider with genuine nested blocks —
   `hashicorp/kubernetes` (`metadata`, `spec`, `container`, `env`,
   `volume_mount`).
2. Confirming by hand that `terraform plan -out=plan.tfplan` succeeds with
   exit 0 even when the provider's `config_path` points at a nonexistent
   file — Terraform only needs live connectivity to *apply*, never to
   *plan* a new resource with no prior state.
3. Adding the provider to `infrastructure/docker/sandbox-terraform.Dockerfile`'s
   offline mirror stage, building it into a **separately tagged**
   `jumptotech/lab-terraform:tf014-dev` image, and confirming `:latest`'s
   image ID and date were unchanged before and after.
4. Designing a plan-only lab (two dynamic blocks: one default iterator,
   one `iterator = vol`) using the same saved-plan-JSON grading pattern
   TF-004/TF-011/TF-022 already use.

One real bug was caught and fixed in this process: the lab's original
`file_content` check for `'"action":"create"'` (singular, string) does
not match genuine Terraform plan JSON, which writes `"actions":["create"]`
(plural, array) — caught by the fixture test failing against a real
captured plan, not assumed. Fixed before the lab shipped.

## 5. Priority 3 — TF-027, TF-028, TF-035, resolved without a remote backend

The roadmap listed all three as blocked on a simulated remote backend
(§5.6 of `04-terraform-35-labs-roadmap.md`). None needed one.

- **TF-028** is genuinely executable, fully offline: the `local` backend
  plus a `terraform_data` resource with a `local-exec sleep` provisioner
  creates a real overlapping window for two concurrently started
  `terraform apply` processes. The losing process's real stderr —
  Terraform's own "Error acquiring the state lock" and a real Lock Info
  block — was captured and confirmed on both the dev machine and inside
  the actual `:latest` sandbox image.
- **TF-027** cannot genuinely initialize any real remote backend offline
  (no S3/Postgres-compatible service is reachable, and giving the sandbox
  network reach was never done). Resolved the same way TF-031 resolves
  the equally-blocked HCP Terraform domain: written analysis, graded by
  reading it, plus a syntax-only, never-initialized `backend "s3"` block.
- **TF-035** composes TF-023's drift pattern, TF-028's lock-contention
  mechanic (via `apply -replace` to re-trigger the slow provisioner
  without a full teardown), and a broken pipeline script (TF-029's
  pattern) into one incident. One technique was investigated and
  **rejected** after testing: a "stuck lock requiring `force-unlock`"
  scenario. Confirmed by hand that it cannot be reproduced genuinely with
  the `local` backend — killing a process mid-apply releases its OS-level
  `flock` immediately (the kernel does this automatically), and a
  hand-planted `.lock.info` file with no real `flock` behind it was
  confirmed to block nothing. That lesson genuinely requires a remote
  backend; it is not documented here as a workaround, and is not
  simulated.

## 6. Priority 4 — trusted `terraform test` execution, resolved without `inspectionCommands`

TF-024's prior grading gap ("structure only, not execution") was resolved
by reusing the SAME pattern every other execution-based lab in this track
already uses: the **student** runs `terraform test -json > test-results.json`
themselves, inside their own sandbox, and the verifier reads that file as
a plain artifact — never executing anything itself.

`inspectionCommands` was considered and rejected for this specific gap:
running `terraform test` runs the student's own `.tftest.hcl`, which the
platform's existing `inspect`/`runScript` split already treats as
materially different from a read-only platform binary question (`ps`,
`ss`). The plain-artifact pattern needed neither capability.

Confirmed for real: a genuine `terraform test -json` against the lab's
reference `.tftest.hcl` (matching the five run-block names the existing
structural checks already require) produces
`"test_summary":{"status":"pass","passed":5,"failed":0,...}`, read back
verbatim in both the fixture test and a live sandbox run.

## 7. A second bug caught: certification domain numbers

While building the certification coverage matrix (`23-certification-coverage-matrix.md`),
cross-referencing this task's own new `certification.domains` fields
against the canonical 37-objective, 8-domain structure recorded in
`09-certification-inventory.md` revealed that six of this task's own new
labs (TF-027, TF-028, TF-029, TF-031, TF-034, TF-035) had been given wrong
domain numbers during authoring (several cited domain `'8'`/`'9'`,
confusing this track's own ad hoc numbering with the canonical
"HCP Terraform Capabilities" domain). All six were corrected before this
report was written, cross-checked against the canonical list, and the
full regression was re-run clean afterward (§8).

## 8. Final regression

```
services/verifier:         125 files, 2247 tests passed
services/lab-orchestrator:   84 files, 1567 passed / 296 skipped (106 files)
typecheck (verifier):       clean
typecheck (lab-orchestrator): clean
npm run validate:labs:      139 labs, 0 errors, 0 warnings
```

No test was skipped or weakened to reach a green run. Every fixture test
added this task uses a plan/state/output fixture captured from a genuine
CLI run against that lab's own reference solution — never hand-constructed
to match the handler's expectations.

## 9. What was not attempted, and why

- **Isolated student-facing integration testing** (a full session
  lifecycle through the real API, not just provider/verifier unit and
  live-sandbox tests) was not attempted this task, consistent with
  precedent in this track (see `14-three-labs-test-report.md` §-adjacent
  notes in prior docs) — it requires a running platform stack, which is
  outside a lab-content task's scope.
- **Fixing the pre-existing certification-domain vocabulary inconsistency**
  across the other 25 Terraform labs (TF-001 through TF-026) was not
  attempted — it predates this task, is already flagged in
  `03-gap-analysis.md` §5, and touching 25 files' certification metadata
  is a separate, reviewable piece of work, not a side effect of adding
  nine new ones.
