# TF-EXPANSION-005B — Core Release Readiness

This document is an engineering assessment, combining both quality-assurance
passes (TF-EXPANSION-005A and -005B) into one final status. It does not
authorize deployment.

## 1. Headline numbers

- **35 Terraform labs, 139 total platform labs** — unchanged counts,
  confirmed again via `validate:labs` and (for the 27 tested this task)
  the live API's own `/health` endpoint.
- **35 / 35 labs now genuinely tested end-to-end** against the real
  platform (8 in TF-EXPANSION-005A, 27 in TF-EXPANSION-005B) — every
  Terraform lab in the catalog has had a real session, a real incorrect
  submission, a real correct solution, real grading, real progress
  persistence, and real cleanup confirmed at least once.
- **3 real platform defects found and fixed across both audits** (two in
  005A: the `terraform_initialized` builtin-provider gap, the
  `.tftest.hcl` suffix crash; one new reusable capability added in 005B:
  `terraform_resource_attribute_in_file`, closing a genuine fabrication
  gap in TF-022's grading).
- **0 new defects found in 005B's 27-lab sweep** beyond tester authoring
  mistakes, which is itself informative: it suggests 005A's two fixes
  addressed the systemic issues present in this curriculum, rather than
  there being a long tail of similar bugs.
- **1 release blocker, unchanged from 005A: TF-014 is not deployable on
  the shared `jumptotech/lab-terraform:latest` tag** until the Dockerfile
  change is actually built and published to it (§3).
- **1 grading-integrity gap partially closed**: TF-022 now cross-validates
  its exported evidence against real, unpredictable state. 3 more labs
  (TF-028, TF-030, TF-035) have the same opportunity available for a
  future task; 5 have no natural binding without restructuring their
  lesson.
- **1 structural testing gap remains: no completed browser-driven student
  session** — every other layer (API, grading, sandbox, persistence) is
  now proven; the thin browser client on top of it is not, for reasons
  specific to this isolated dev stack's missing identity provider, not
  the platform's production code (`33-student-workflow-testing.md`).

## 2. Individual readiness matrix — all 35 Terraform labs

Grading: **F**ully automatically graded, **P**artially (relies in part on
a student-editable exported artifact), **W**ritten conceptual exercise
(never executes). E2E: which audit(s) confirmed a full live-platform
pass. Verdict: **Ready**, **Ready with noted limitation**, or
**Blocked**.

| Lab | Title | Grading | E2E confirmed | Known limitation | Verdict |
|---|---|---|---|---|---|
| TF-001 | Terraform Init, Plan & Apply | F | 005A | None | Ready |
| TF-002 | Variables and Input Values | F | 005B | None | Ready |
| TF-003 | Outputs and Exposed Values | F | 005B | None | Ready |
| TF-004 | Terraform State | F | 005B | None | Ready |
| TF-005 | Multiple Resources and Dependencies | F | 005B | None | Ready |
| TF-006 | Local Values and Data Sources | F | 005B | None | Ready |
| TF-007 | Building a Reusable Module | F | 005A | None | Ready |
| TF-008 | Resource Lifecycle Rules | F | 005B | None | Ready |
| TF-009 | Importing Existing Resources | F | 005A | None | Ready |
| TF-010 | Troubleshooting a Broken Configuration | F | 005B | None | Ready |
| TF-011 | Reading and Saving an Execution Plan | P | 005B | Exported plan.json is self-reported (§ grading integrity); no natural unpredictable value to cross-validate without changing the lesson | Ready with noted limitation |
| TF-012 | Destroying Infrastructure Safely | F | 005B | None | Ready |
| TF-013 | Count and for_each | F | 005B | None | Ready |
| TF-014 | Dynamic Blocks | P (plan-only, self-reported evidence) | 005A, 005B (against `005b-release-candidate`) | **Not deployable on shared `:latest` until the Dockerfile change is built and published (§3)** | **Blocked (image deployment only — lab content itself is correct)** |
| TF-015 | Module Composition | F | 005B | None | Ready |
| TF-016 | Explicit Dependencies with depends_on | F | 005B | None | Ready |
| TF-017 | Complex Types | F | 005B | None | Ready |
| TF-018 | Expressions and Functions | F | 005B | None | Ready |
| TF-019 | Multiple Environments with tfvars and Workspaces | F | 005A | None | Ready |
| TF-020 | Sensitive Variables and Outputs | F | 005B | None | Ready |
| TF-021 | Provider and Terraform Version Constraints | F | 005B | None | Ready |
| TF-022 | Safe Refactoring with moved Blocks | P → improved | 005B (incl. new cross-check proven live) | Exported plan.json's own non-random fields remain self-reported; the one genuinely unpredictable field (pet id) is now cross-validated | Ready with noted (narrowed) limitation |
| TF-023 | Detecting and Reconciling Infrastructure Drift | F | 005B | None | Ready |
| TF-024 | Automated Testing with terraform test | **P, explicitly** | 005A (incl. a real crash found and fixed) | test-results.json is self-reported; verifier-triggered execution investigated and rejected (security boundary) | Ready with noted limitation |
| TF-025 | Custom Conditions | F | 005B | None | Ready |
| TF-026 | The Local Backend | F | 005B | None | Ready |
| TF-027 | Remote Backends and State Sharing | W | 005B | By design — never executes | Ready |
| TF-028 | State Locking and Concurrent Apply Safety | P | 005A (incl. a real defect found and fixed) | lock-error.log self-reported; has a natural unpredictable value (resource UUID) not yet wired to a cross-check — future-task candidate | Ready with noted limitation |
| TF-029 | Terraform in a CI/CD Pipeline | P | 005B | plan.json self-reported, deterministic content, no natural cross-check available | Ready with noted limitation |
| TF-030 | Provisioners, local-exec, and Why to Avoid Them | P | 005A/B (defect found and fixed in 005A) | deploy.log self-reported; has a natural unpredictable value not yet wired to a cross-check — future-task candidate | Ready with noted limitation |
| TF-031 | HCP Terraform and Remote Operations: Concepts | W | 005B | By design — never executes | Ready |
| TF-032 | Capstone: Build a Three-Tier Local Environment | F | 005B | None — no exported-artifact checks at all | Ready |
| TF-033 | Capstone: Diagnose and Ship Under Time Pressure | F | 005B | None | Ready |
| TF-034 | Capstone: Refactor a Legacy Configuration | P | 005B | refactor-plan.json self-reported; no natural unpredictable value in current design | Ready with noted limitation |
| TF-035 | Capstone: On-Call Incident | P | 005A | incident-lock-error.log self-reported; has a natural unpredictable value not yet wired to a cross-check — future-task candidate | Ready with noted limitation |

**Grading classification, confirmed by direct count against the matrix
above: 24 fully automatically graded (F), 2 written conceptual exercises
(W), 8 with a named grading-integrity limitation (P, excluding TF-014),
and 1 deployment-blocked (TF-014, itself also partially graded, counted
once under "deployment-blocked" rather than twice). 24 + 2 + 8 + 1 = 35.**

**Readiness tally (a different axis — whether a lab can be used today):
26 Ready outright, 8 Ready with a specifically-named limitation
(all grading-integrity related, all documented, none newly discovered as
a surprise), 1 Blocked specifically on image deployment (TF-014 — its
lesson content and grading are correct and proven; only the shared
`:latest` tag needs rebuilding). 26 + 8 + 1 = 35.**

## 3. TF-014 — unchanged status, re-confirmed

Re-verified this task against a *freshly built*, independently-tagged
candidate image (`005b-release-candidate`, built from the current
committed Dockerfile, confirmed to differ from `:latest` only by the
`hashicorp/kubernetes` provider mirror addition) and, this time,
confirmed through the **live running platform** as well as a bare
container: a real session was started against this image via
`TERRAFORM_SANDBOX_IMAGE`, and TF-014 passed all 9 checks genuinely. The
deployment blocker from `30-release-readiness.md` §2 is unchanged and
restated plainly: **`jumptotech/lab-terraform:latest` still does not
contain the kubernetes provider.** Building and publishing the current
Dockerfile as `:latest` (the normal `npm run sandbox:build` path) is the
one remaining step before any real student can use this lab.

## 4. Verdict

**Not a release approval.** Stated plainly:

- All 35 Terraform labs have now been individually confirmed to work
  correctly against the real platform — session creation, starter files,
  rejection of wrong answers, acceptance and grading of correct ones,
  durable progress, clean termination. This is a materially stronger
  claim than either prior report could honestly make.
- Three real defects were found and fixed across the two QA passes; zero
  new ones in this pass's 27-lab sweep.
- TF-014 remains genuinely blocked on a one-step image deployment, not on
  anything about the lab's design or grading.
- Grading-integrity limitations are now named individually, per lab, with
  one concretely improved (TF-022) and three more identified as
  low-effort future improvements (TF-028, TF-030, TF-035) rather than
  left as an undifferentiated "9 labs have limitations."
- Browser-driven student workflow testing remains the one unverified
  layer, for reasons specific to this audit's own isolated test
  environment, not the production code path.

Unresolved limitations carried forward: the image-deployment step for
TF-014; the 8 labs with a named, unimproved (or, for TF-022, partially
improved) grading-integrity limitation; the untested browser layer; and the
investigated-and-rejected verifier-triggered-execution path for TF-024,
which remains the correct call rather than an open gap.
