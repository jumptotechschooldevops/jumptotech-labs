# TF-EXPANSION-005A — Release Readiness

This document is an engineering assessment, not a release approval. It
does not authorize deployment; it states exactly what is and is not true
about the current working tree, so whoever does make a release decision
has accurate information.

## 1. Headline numbers

- **35 Terraform labs, 139 total platform labs** — confirmed three
  independent ways: `npm run validate:labs`, direct directory count, and
  the running API's own `/health` endpoint during live testing.
- **2247 verifier tests, 1569 orchestrator tests, both suites 100%
  passing.** Both workspaces typecheck clean.
- **2 real, previously-undetected defects found and fixed this audit**
  (full detail in `29-end-to-end-validation.md` §4) — both would have
  caused real students to fail or crash on labs their own reference
  solutions correctly complete.
- **1 release blocker found: TF-014 is not deployable on the current
  shared `jumptotech/lab-terraform:latest` tag.** See §2.
- **1 overclaim corrected**: TF-024's grading was described as
  "resolved" trusted execution in the prior task; it is not, and is now
  classified partially automatically graded (`27-grading-integrity-review.md`).
- **9 of 35 labs (≈26%) carry a self-reported-artifact grading risk**,
  named individually in `26-core-quality-audit.md` §2, not unique to this
  task's new labs.
- **5 of 37 certification objectives are genuinely missing** (no lab,
  no study material, no question, on this branch) — `28-certification-objective-coverage.md`.

## 2. TF-014 — investigated, verified, and found genuinely blocked on deployment

**The inconsistency the task asked about is real.** Prior reports
described TF-014 as "resolved" and "live-sandbox-tested" while actually
testing it only against a separately-tagged development image
(`jumptotech/lab-terraform:tf014-dev`), never against the shared
`:latest` tag every real student session actually provisions
(`DEFAULT_TERRAFORM_SANDBOX_IMAGE` in `terraform-provider.ts`). Verified
directly this audit:

```
$ docker run --rm jumptotech/lab-terraform:latest sh -c \
    "find /opt/terraform/mirror -maxdepth 4 -type d"
.../registry.terraform.io/hashicorp/local
.../registry.terraform.io/hashicorp/random
# no kubernetes entry
```

`:latest` genuinely does not contain the `hashicorp/kubernetes` provider.
**Any real student attempting TF-014 today, against the actually-deployed
image, gets a `terraform init` failure** (no network, no mirror entry for
the provider the lab requires) — the lab is non-functional in its current
deployed form, regardless of how thoroughly its *design* was tested.

A fresh, independently-tagged candidate image
(`jumptotech/lab-terraform:005a-candidate`) was built from the current
(uncommitted, tracked) Dockerfile for this audit, confirmed to differ
only by the kubernetes-provider mirror addition, and verified three ways:

1. TF-014's full exercise, run for real with `--network none`, against
   this candidate image — genuine `terraform init`/`plan`, genuine plan
   JSON, exit 0.
2. Backward compatibility — an unrelated `random_pet` + `local_file`
   configuration applied successfully in the same image, exit 0.
3. **Through the real platform end-to-end** (not just a bare container):
   a live session was started against this exact image via
   `TERRAFORM_SANDBOX_IMAGE=jumptotech/lab-terraform:005a-candidate`, and
   TF-014 passed all 9 checks for real (`29-end-to-end-validation.md` §3).

`jumptotech/lab-terraform:latest`'s image ID and creation date were
confirmed unchanged before and after every build and test in this audit
(`c670ba698602`, 2026-12-13).

**Exact requirement for deployment**: before TF-014 can be offered to any
real student, `infrastructure/docker/sandbox-terraform.Dockerfile`'s
current changes (adding `hashicorp/kubernetes` 2.31.0 to the offline
provider mirror) must be built and published as the platform's actual
`jumptotech/lab-terraform:latest` tag — the normal `npm run sandbox:build`
path, not a throwaway dev tag. This is a one-step, low-risk, already-
verified-compatible change; it has simply never been applied to the tag
that matters.

## 3. Grading integrity — honest summary

- **24 of 35 labs are fully automatically graded** against real Terraform
  state/config, with no exported-artifact soft spot.
- **9 of 35 rely in part on a student-writable exported artifact**
  (a saved plan's JSON, a shell transcript, a markdown write-up) that
  cannot be architecturally distinguished from a hand-typed fake. This
  includes TF-024 specifically (Phase 2's focus) and is not unique to it.
- **2 labs are entirely written-conceptual** by design (TF-027, TF-031),
  appropriately so given what HashiCorp's own exam catalog classifies as
  conceptual for the corresponding objectives.
- No fix for the broader exported-artifact pattern was made or
  recommended beyond naming it precisely — see
  `27-grading-integrity-review.md` §6 for what a real fix would require
  and why it was not attempted here.

## 4. Certification coverage — honest summary

22 of 37 objectives are fully, genuinely hands-on covered. 6 are partial.
3 are conceptual-only exactly where HashiCorp's own catalog says that is
correct. **5 are genuinely missing** — no lab, no study material, no
question exists for them anywhere on this branch (1a, 1b, 1c, 5d, 7c).
None of the study units or question bank described in earlier reports as
"inventoried" actually exist on this branch; they remain only on the
unmerged `origin/platform-terraform` branch. See
`28-certification-objective-coverage.md`.

## 5. Regression

```
services/verifier:         125 files, 2247 tests passed
services/lab-orchestrator:  84 files, 1569 passed / 296 skipped (106 files)
typecheck (both workspaces): clean
npm run validate:labs:      139 labs, 0 errors, 0 warnings
```

Test-count discrepancy investigated: verifier went from 2247 (end of
TF-EXPANSION-005) to 2247 (end of this audit) — unchanged, because the
two `lab.yaml` fixes (removing `terraform_initialized` from TF-028/030)
removed assertions from the *same* fixture files they were in, netting
zero change in file count; orchestrator went from 1567 to 1569 (+2), the
two new `container-provider.test.ts` cases covering the suffix-validation
fix. Both deltas are accounted for exactly, not estimated.

## 6. Verdict

**Not a release approval.** This is an engineering status report. Stated
plainly:

- The core 35-lab Terraform curriculum is substantively sound: 24 labs
  fully automatically graded with no caveats found, prerequisite
  ordering and learning-path registration both verified correct, student
  progress compatible by construction.
- **TF-014 must not be offered to real students until the sandbox image
  rebuild in §2 is actually deployed to `:latest`.** This is the one hard
  blocker this audit found.
- TF-024's grading should be understood as "real structural checks on a
  real test file, plus an unverifiable self-reported execution summary,"
  not "verified execution" — a correction, not a new defect.
- The two defects found and fixed this audit (TF-028/030's
  `terraform_initialized` gap, the `.tftest.hcl` suffix crash) are fixed,
  tested, and confirmed via live re-grading — but their discovery, only
  by actually running sessions against the real platform, is reason for
  appropriate caution about the 27 labs this audit did not re-run the
  same way.
- 5 certification objectives have zero coverage of any kind on this
  branch; closing them is a small, well-scoped next step, not a
  structural problem.

Unresolved limitations carried forward, stated for the commit body: the
exported-artifact grading pattern (9 labs), the 5 missing certification
objectives, and the 27 labs not re-verified end-to-end this audit.
