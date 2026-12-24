# 43 — The Final Five Labs: TF-046 through TF-050

TF-EXPANSION-007 adds the last five labs needed to reach the curriculum's
50-lab target: **50 Terraform labs / 154 total platform labs**, confirmed
by `npm run validate:labs` ("154 labs registered from 154 lab.yaml files;
0 errors, 0 warnings").

## Why these five are a distinct category from TF-036–045

TF-036 through TF-045 (TF-EXPANSION-006) are production *incidents* —
each one opens with a ticket naming a severity and a business impact.
TF-046 through TF-050 are independent technical *interview challenges* —
the format the original `22-advanced-labs-design.md` design doc called
out as testing a different skill than incident response: synthesis from
minimal guidance, under the kind of ambiguity a real interview or code
review presents, with written communication graded alongside the
technical fix. They live in their own learning-path stage,
`terraform-interview-challenges`, distinct from `terraform-incidents`,
for exactly this reason.

## The five labs

| ID | Title | What it tests that no other lab does |
|---|---|---|
| TF-046 | Interview Challenge: Terraform Infrastructure Refactoring | Eliminating duplication across three *working* resource blocks via `for_each` + `moved`, with zero destroy — distinct from TF-034 (module extraction + orphan state surgery) and TF-038 (fixing an *already-broken* index-keyed for_each) |
| TF-047 | Interview Challenge: State Recovery and Drift Investigation | Diagnosing which of two resources — both reported as "will be created" in the same plan — needs `import` and which needs a plain reconciling `apply`, with no label telling you which is which |
| TF-048 | Interview Challenge: Reusable Multi-Environment Modules | One module, called three times with environment-specific values, with nothing environment-specific inside the module itself — distinct from TF-007 (module used once), TF-015 (nested module composition), and TF-019 (environments via workspaces, no module at all) |
| TF-049 | Interview Challenge: Production Deployment Troubleshooting | A saved Terraform plan file applied after the configuration changed underneath it — genuinely silent, no error, a mechanic this curriculum had never taught before |
| TF-050 | Senior DevOps Terraform Interview Challenge | A comprehensive final assessment: build an entire configuration from a one-paragraph spec with zero starter scaffolding, answer three short technical questions correctly, and translate the deployment into a jargon-free stakeholder summary |

## Duplication check against the existing 45

Each design was checked against every existing lab's title and task
description before being written (see the full title list in
`44-complete-50-labs-matrix.md`). The closest neighbors and how each new
lab is distinct:

- **TF-046 vs. TF-034**: TF-034 extracts resources into a *module* and
  surgically removes an orphaned one from state with `terraform state
  rm`. TF-046 never introduces a module — it collapses three resources
  into one `for_each`, a different mechanic entirely.
- **TF-047 vs. TF-009 and TF-023**: both of those labs tell the student
  up front which single technique (import, or drift reconciliation)
  applies. TF-047's entire premise is that neither is labeled, and the
  two problems happen to look identical in `terraform plan`'s output.
- **TF-048 vs. TF-007, TF-015, TF-019, TF-032**: none of the other four
  combines "author one module" with "call it more than once with
  different real values" — each of those four touches only one half of
  that combination.
- **TF-049**: no existing lab touches saved-plan staleness at all — the
  closest, TF-011, teaches saving and reading a plan, never a stale one.
- **TF-050 vs. TF-032–035 and TF-045**: TF-050 is the only lab with zero
  starter `.tf` scaffolding at all (TF-032's capstone still hands the
  student two already-declared resources) and the only lab grading a
  stakeholder-register writing shift.

## Reproducibility, confirmed by hand before each lab shipped

- **TF-046**: applying the three-block starter, then replacing it with
  one `for_each`-driven resource plus three `moved` blocks, plans
  "0 to add, 0 to change, 0 to destroy" — confirmed against a real
  `terraform apply`/`plan` cycle, not assumed.
- **TF-047**: a real, genuinely captured state (never hand-fabricated)
  with one resource removed via `terraform state rm` and the other's
  real file hand-edited produces a plan reporting *both* resources as
  "will be created," for two unrelated reasons; `terraform import
  random_integer.service_port 8750,8000,9000` preserves the exact value
  rather than regenerating it.
- **TF-048**: one module called three times with different
  `environment`/`replicas` values produces three independently correct
  manifests in one real `apply`; `jsonencode`'s alphabetical key
  ordering was confirmed, not assumed.
- **TF-049**: confirmed against the real, unmodified sandbox image
  (`jumptotech/lab-terraform:latest`) that `terraform apply
  <stale-plan-file>` applies silently, with no error or warning, after
  the configuration changed underneath it — this is not a hypothetical
  risk description, it is observed, reproducible CLI behavior.
- **TF-050**: the full combination — a validated variable, a sensitive
  variable, and two fixed outputs — was built and applied for real
  before being written into the lab's grading.

## One real grading-integrity defect found and fixed during live testing

TF-047's first version checked the drifted resource's reconciliation via
`terraform_resource_attribute_equals` reading the *state's* own
last-recorded `content` attribute. Live-testing against a real session
(not a fixture, where the author controls every input) surfaced that
this check **passed even with nothing done**, because the pre-seeded
state's `content` attribute already said the post-reconciliation value —
the real drift was between the live file on disk and state, never
between state and configuration. Fixed by reading the real file directly
with `file_content` instead, which only changes once the student has
actually run `terraform apply`. See `45-final-regression-report.md` §5
for the full account, including why the fixture suite alone could not
have caught this (the fixture test's author also controls the "state,"
so the same blind spot was baked into the fixture until live testing
exposed it).
