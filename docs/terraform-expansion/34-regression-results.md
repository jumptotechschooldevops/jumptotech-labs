# TF-EXPANSION-005B — Regression Results (Phase 5)

## 1. Summary

| Check | Before this task (005A checkpoint 99f6b232) | After this task | Delta |
|---|---|---|---|
| Verifier tests | 2247 passed | **2249 passed** | +2 (new `terraform_resource_attribute_in_file` cross-checks in `terraform-tf022-moved-blocks.test.ts`, §2) |
| Orchestrator tests | 1569 passed / 296 skipped | **1569 passed / 296 skipped** | 0 — no orchestrator test content changed this task beyond the new requirement type's schema, which added no new test file |
| Typecheck, both workspaces | clean | **clean** | 0 |
| `npm run validate:labs` | 139 labs, 0 errors, 0 warnings | **139 labs, 0 errors, 0 warnings** | 0 — no lab added or removed; TF-022 gained one requirement, not a new lab |
| Learning-path validation | passing (part of `validate:labs`) | **passing** | 0 |

## 2. Discrepancy investigation

The only count that moved is the verifier suite, +2. Fully accounted for:
both new assertions live in `terraform-tf022-moved-blocks.test.ts`
(`describe('TF-022 — fabricated plan evidence caught (TF-EXPANSION-005B)')`),
proving the new `terraform_resource_attribute_in_file` requirement type
both passes on genuine evidence and fails on a fabricated value. No
existing test was removed, skipped, or weakened to produce this number;
every test that passed before this task still passes, unmodified, except
the two the new requirement type caused to need updating (`REFERENCE_PLAN_JSON`
gained a real `id` field so the pre-existing "passes every check" test
continued to pass against the newly-added sixteenth requirement — see
`32-grading-improvements.md` §2).

No other discrepancy exists. Every file changed this task
(`git status --short` reviewed directly, not inferred): one lab.yaml
(`tf-022-moved-blocks/lab.yaml`, +17 lines, one new requirement), one
schema file (`requirements.ts`), one handler file
(`handlers/terraform.ts`), one registry file (`registry.ts`), one test
file. Nothing else in the 35-lab catalog, the other 8 verifier handler
families, or the orchestrator's provider code was touched.

## 3. Commands run, verbatim

```
$ npx vitest run --root services/verifier
 Test Files  125 passed (125)
      Tests  2249 passed (2249)

$ npx vitest run --root services/lab-orchestrator
 Test Files  84 passed | 22 skipped (106)
      Tests  1569 passed | 296 skipped (1865)

$ (cd services/verifier && npx tsc --noEmit)     # clean, no output
$ (cd services/lab-orchestrator && npx tsc --noEmit)  # clean, no output

$ npm run validate:labs
139 labs registered from 139 lab.yaml files; learning paths: devops-engineer; 0 errors, 0 warnings
```

## 4. Live-platform confirmation, beyond unit tests

Unlike a typical regression report, this task's changes were additionally
confirmed against the real, running isolated platform (not just vitest
fixtures): TF-022 was re-graded live, twice — once with genuine exported
evidence (pass) and once with that evidence hand-fabricated inside the
live sandbox (fail, citing the new check specifically) — see
`32-grading-improvements.md` §2 for the full transcript. This is a
stronger confirmation than the fixture suite alone provides, since it
proves the new check behaves identically against a real `terraform show
-json` output as it does against the trimmed fixture used in the unit
test.

## 5. Cleanup confirmation

The isolated `jtt-005b-qa` stack (postgres, api, terminal, sandboxd, web,
plus the scratch OIDC overlay from Phase 4) was torn down with
`docker compose down -v`, removing its network and volume. `.env` and the
placeholder `infrastructure/kind/generated/` directory created for this
task's isolated testing were deleted; `git status --short` confirms
neither was ever tracked. `docker ps --filter name=jtt-lab-` returned
empty at the end of every phase that created sandbox containers — no
leaked sessions. The two unrelated running projects on this host
(`jumptotech-career-ai`, `career-ai-beta-test`) were confirmed present and
unaffected at the end of this task, the same as at its start.
