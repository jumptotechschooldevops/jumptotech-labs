# TF-EXPANSION-005A — Core Quality Audit (Phase 1)

Independent inspection of actual source and configuration, not a replay of
earlier reports' claims. Two genuine, previously-undetected defects were
found and fixed during this audit; both are documented in full in
`29-end-to-end-validation.md` and summarized here.

## 1. Counts (verified against source, not quoted from a prior doc)

```
$ npm run validate:labs
139 labs registered from 139 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

- **35 Terraform labs** — counted directly from `labs/terraform/tf-*/`
  directory listing (TF-001 through TF-035, no gaps, no duplicates).
- **139 total platform labs** — confirmed both by `validate:labs` and
  independently by the running API's own `/health` endpoint during Phase 5
  (`"labsLoaded":139,"labLoadErrors":[]`).
- **Unique lab IDs** — `validate:labs`'s own duplicate-ID check: 0 errors
  across all 139. Confirmed independently: `grep -h '^id:' labs/*/*/lab.yaml
  | sort | uniq -d` returns nothing.
- **Learning-path registration** — all 35 Terraform lab IDs appear in
  `labs/learning-paths/devops-engineer.yaml`'s `terraform` stage; verified
  by direct grep, not assumed from `validate:labs`'s pass alone.
- **Prerequisite ordering** — enforced by `validate:labs` itself (0
  errors); spot-checked TF-034 (prereqs TF-004, TF-022) and TF-035
  (prereqs TF-023, TF-028, TF-029) by hand against their numeric `order`
  values — both dependents sit at a higher order than every prerequisite.
- **Student progress compatibility** — `services/lab-orchestrator/src/learning-progress.ts`
  keys progress entirely by `labId: string`, resolved dynamically against
  the loaded catalog; there is no hardcoded lab-ID enum anywhere in the
  progress path. New lab IDs need no migration. Confirmed live in Phase 5:
  `/api/me/progress` correctly reported `"total": 139` and tracked
  TF-001/007/009/014/019/024/028/035 individually by ID.
- **Starter-project availability** — every lab that needs seeded files has
  a non-empty `setup.files` list; TF-027 and TF-031 (written-analysis
  labs) deliberately have none, and are the only two labs without one.
- **Instructor solution isolation** — grepped every hint block across all
  nine labs shipped in TF-EXPANSION-005 for a literal `resource "` — zero
  matches. No `setup.files` entry anywhere points at a solution or answer
  file. Hints stay at the level of what to look at, never a working
  snippet.

## 2. Full inventory — all 35 labs, classified

Grading classification uses three categories, defined precisely because
the task warned against assuming "automated" means "tamper-proof":

- **Fully automatically graded** — every requirement reads real Terraform
  state, re-parses real HCL the student had to write, or reads a file that
  is itself the *output* of an applied resource (cross-validated against
  state). Nothing here is a free-form exported transcript.
- **Partially automatically graded** — the lab mixes genuine state/config
  checks with at least one check whose primary evidence is a free-form
  exported artifact (a saved plan's JSON, a shell transcript log, a
  markdown write-up) that the verifier cannot distinguish from a
  hand-typed fake. See `27-grading-integrity-review.md` for the full
  analysis — this is a platform-wide pattern, not unique to any one lab.
- **Written conceptual exercise** — the lab never runs Terraform at all,
  by design; grading is 100% a read of a written analysis file plus a
  syntax-only, never-initialized HCL example.

| Lab | Grading | Live-sandbox tested | Full E2E tested (this audit) | Known limitations |
|---|---|---|---|---|
| TF-001 | Fully | Yes (prior tasks) | **Yes — confirmed this audit** | None found |
| TF-002 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-003 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-004 | Partially (plan-adjacent checks use real state only — fully, on inspection) | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-005 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-006 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-007 | Fully | Yes (prior tasks) | **Yes — confirmed this audit** | None found |
| TF-008 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-009 | Fully | Yes (prior tasks) | **Yes — confirmed this audit** | None found |
| TF-010 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-011 | Partially (plan.json is the lesson itself) | Yes (prior tasks) | Not re-run this audit | Exported-artifact risk, pre-existing (§27) |
| TF-012 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-013 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-014 | Partially (plan.json evidence) | Yes (dev image + `tf014-dev`) | **Yes — confirmed this audit, against an independently rebuilt candidate image** | See `29-end-to-end-validation.md` and `30-release-readiness.md` — **not deployable on the current shared `:latest` tag** |
| TF-015 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-016 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-017 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-018 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-019 | Fully | Yes (prior tasks) | **Yes — confirmed this audit, real workspaces** | None found |
| TF-020 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-021 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-022 | Partially (refactor-plan.json evidence) | Yes (prior tasks) | Not re-run this audit | Exported-artifact risk, pre-existing (§27) |
| TF-023 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-024 | **Partially — explicitly, per Phase 2 (see `27-grading-integrity-review.md`)** | Yes | **Yes — confirmed this audit; found and fixed a crash (§29)** | `test-results.json` is self-reported, not verifier-triggered |
| TF-025 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-026 | Fully | Yes (prior tasks) | Not re-run this audit | Relies on prior tasks' claim |
| TF-027 | Written conceptual | N/A (never executes) | Not applicable | By design |
| TF-028 | Partially (lock-error.log + LOCK-NOTES.md) | Yes | **Yes — confirmed this audit; found and fixed a `terraform_initialized` defect (§29)** | Log/notes are self-reported |
| TF-029 | Partially (plan.json evidence) | Yes | Not re-run this audit | Exported-artifact risk (§27) |
| TF-030 | Partially (deploy.log + REFLECTION.md) | Yes | Not re-run this audit; defect fixed from TF-028's discovery | Log/reflection are self-reported |
| TF-031 | Written conceptual | N/A (never executes) | Not applicable | By design |
| TF-032 | **Fully** (no exported-artifact checks at all) | Yes | Not re-run this audit | None found |
| TF-033 | **Fully** (no exported-artifact checks at all) | Yes | Not re-run this audit | None found |
| TF-034 | Partially (refactor-plan.json evidence) | Yes | Not re-run this audit | Exported-artifact risk (§27) |
| TF-035 | Partially (incident-lock-error.log + INCIDENT-REPORT.md) | Yes | **Yes — confirmed this audit, full 3-part incident** | Log/report are self-reported |

**24 fully automatically graded, 9 partially automatically graded, 2
written conceptual exercises.** 8 of the 35 were re-run through the real
platform end to end in this audit (Phase 5's representative list); the
other 27 rely on documentation from prior tasks that this audit did not
independently re-execute, stated plainly per "never mark unexecuted tests
as passed."

## 3. Two real defects found this audit, not assumed

Full technical detail in `29-end-to-end-validation.md` §3; summarized:

1. **`terraform_initialized` fails for any lab whose reference solution
   declares no external provider** (TF-028, TF-030) — a genuine,
   successful `terraform init`/`apply` against a `terraform_data`-only
   configuration never creates `.terraform/` or `.terraform.lock.hcl`,
   because there is no external plugin to install or lock. Both labs'
   `terraform_initialized` requirement was removed; the remaining checks
   already require a real, applied `terraform.tfstate`.
2. **Listing files by a multi-dot suffix (`.tftest.hcl`) crashed with a
   500**, `'<suffix>' is not a valid file suffix` — `listSandboxFiles`'s
   suffix validation only ever accepted one dot-segment. This crashed
   every single `terraform test` check in TF-024 when run against the
   real platform; no fixture test could have caught it, since fixtures
   mock `list()` directly and never reach this validation. Fixed in
   `services/lab-orchestrator/src/providers/container/sandbox-provider.ts`.

Neither defect was visible from reading `lab.yaml` files or fixture tests
alone — both were found only because Phase 5 ran real sessions against
the real, running platform.

## 4. What this audit did not re-verify

27 of the 35 labs were not re-run end-to-end this audit (only read,
cross-referenced, and confirmed present in the catalog with correct
prerequisites and grading structure). Their "live-sandbox tested" status
rests on prior tasks' own test reports
(`05-recovery-test-report.md`, `10-verifier-test-report.md`,
`14-three-labs-test-report.md`, `19-task004-test-report.md`,
`24-task005-test-report.md`), not on independent re-execution here. Given
that two of the eight labs this audit DID re-run had real, previously
undetected defects, it is a documented limitation — not a claim — that the
remaining 27 could not be assumed defect-free on the strength of this
audit alone.
