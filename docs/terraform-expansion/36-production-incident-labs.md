# 36 — Production Incident Response Labs (TF-036 through TF-045)

TF-EXPANSION-006 adds ten advanced labs to the Terraform curriculum, each
framed as a realistic production incident rather than a guided exercise.
Baseline: 35 Terraform labs / 139 total platform labs, at commit `8ecff5e2`.
After this task: **45 Terraform labs / 149 total platform labs**, confirmed
by `npm run validate:labs` ("149 labs registered from 149 lab.yaml files; 0
errors, 0 warnings").

## Why incident framing, not guided exercises

TF-001 through TF-035 teach Terraform's language and workflow directly: here
is a concept, here is how to use it correctly. These ten labs assume that
knowledge and teach the other half of the job — recognizing that something
is wrong from its symptoms, forming a hypothesis, and fixing it without
destroying the infrastructure it protects. Every lab's `story:` field is
written as an engineering ticket, not a lesson plan, and the `task:`
description never names the root cause directly.

## The ten labs

| ID | Title | Fictional company | Core failure mode |
|---|---|---|---|
| TF-036 | Stuck Terraform Apply | — | Telling a genuinely hung operation apart from one that is merely slow |
| TF-037 | Provider Upgrade Breaks Plan | — | An unsatisfiable `~>` constraint, offline |
| TF-038 | for_each Key Migration Failure | — | Index-keyed `for_each` destroying untouched resources on a list edit |
| TF-039 | Duplicate Resource Address | — | The same resource declared in two merged files |
| TF-040 | Terraform Dependency Cycle | — | Two resources referencing each other directly |
| TF-041 | Sensitive Data Exposure | — | An unmarked `sensitive` variable/output printing in plaintext |
| TF-042 | Wrong Workspace Deployment | — | Production workspace holding another environment's applied values |
| TF-043 | Dependency Lock File Mismatch | FinTrust | A committed lock file whose checksum doesn't match this environment's mirror |
| TF-044 | Silent Terraform Output Regression | NexaMarket | `try()` silently masking a typo'd JSON key |
| TF-045 | Terraform State Committed to Git | EstateFlow | A credential sitting in plaintext in a committed `terraform.tfstate` |

(TF-036 through TF-042 name their company inline in the `story:` field's
prose rather than a single fixed name, varying the scenario; TF-043-045 use
one fixed fictional company each, per the task's explicit naming list.)

## Confirming every incident-ticket field (Phase 2)

Every lab's `story:` field was re-read against the task's required list.
All ten contain, in order: an Incident ID (`INC-xxxx`), a Severity, a
business scenario naming a fictional company, a business impact statement,
symptoms, available evidence, investigation objectives, an expected outcome,
a time estimate, and success criteria. None reveal the root cause directly —
the closest any comes is TF-036's story distinguishing "genuinely stuck" from
"merely slow" as the *question*, not the answer.

Every lab also carries exactly three `hints:`, strictly progressive:

1. **Investigation direction** — where to look, not what's wrong.
2. **Relevant Terraform concept** — the mechanism involved, named generically.
3. **Specific troubleshooting guidance** — the concrete next command or
   comparison, stopping short of handing over the fix itself.

## Genuine reproducibility, confirmed by hand

Every incident mechanism was run against the real Terraform CLI (sandbox
image uses 1.9.8; the dev machine used for verification runs 1.14.6) before
being written into a lab, not assumed from documentation:

- **TF-037**: `random = { version = "~> 4.0" }` genuinely fails
  `terraform init` offline with "no available releases match the given
  constraints" — the offline mirror only has 3.6.3.
- **TF-038**: an index-keyed `for_each` genuinely plans a destroy/recreate of
  every surviving instance when the underlying list is edited; `moved`
  blocks genuinely prevent it.
- **TF-039**: two files each declaring `local_file.service_manifest`
  genuinely fails `terraform validate` with "Duplicate resource
  configuration."
- **TF-040**: `local_file.primary` and `local_file.secondary` referencing
  each other directly genuinely fails with `Error: Cycle:
  local_file.secondary, local_file.primary`.
- **TF-043**: a `.terraform.lock.hcl` with a fabricated `h1:` hash genuinely
  fails `terraform init` with "doesn't match any of the checksums previously
  recorded in the dependency lock file"; deleting and regenerating it
  genuinely produces a clean, freshly-verified lock file — without disabling
  checksum verification, per the task's explicit constraint.
- **TF-044**: `try(local_file.x.filename, fallback)` referencing an
  *undeclared resource* genuinely fails `terraform plan` outright — `try()`
  cannot catch a static reference error. The lab had to be redesigned around
  this finding: the actual silent-regression mechanism is a typo'd *key*
  inside a `jsondecode()` object, which `try()` genuinely, silently
  swallows, confirmed end-to-end with a real `apply`.
- **TF-045**: no `git` binary exists in the sandbox image (confirmed against
  `infrastructure/docker/sandbox-linux.Dockerfile`'s package list), so this
  lab represents the committed-state incident entirely as seeded files
  (`terraform.tfstate`, `.gitignore`, a plain-text `COMMIT-HISTORY.txt`
  standing in for `git log --stat`) rather than asking the platform to run
  real git inside a sandbox that doesn't have it. No real git history is
  touched by this lab, satisfying that constraint by construction.

## Where the ten labs live in the curriculum

`labs/learning-paths/skills.yaml` gained one new skill category,
`terraform.incident-response`. `labs/learning-paths/devops-engineer.yaml`'s
existing `terraform` stage had already reached its 40-item `labs:` cap (a
hard schema limit at `services/lab-orchestrator/src/learning-paths.ts:118`),
so these ten labs live in a new stage, `terraform-incidents`, positioned
between `terraform` and `kubernetes`. TF-040 is the stage's one required
("core") lab — chosen because it is the only one of the ten whose own
prerequisites (TF-005, TF-006) are themselves core labs in the `terraform`
stage, which the schema requires of any core lab. The other nine are
`optional: true`.

## Grading classification

| Lab | Classification |
|---|---|
| TF-036 – TF-040 | Fully automatic |
| TF-041 | Fully automatic |
| TF-042 | Fully automatic |
| TF-043 | Fully automatic |
| TF-044 | Fully automatic |
| TF-045 | Partial-automatic — structure is graded exactly (required headings, the named credential, the required phrases), prose *quality* is not, and is not claimed to be |

See `38-incident-interview-questions.md` for the instructor-support
interview material and `40-updated-release-readiness.md` for the full
grading-integrity and regression picture.
