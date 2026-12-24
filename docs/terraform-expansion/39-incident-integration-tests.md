# 39 — Live Integration Testing: Production Incident Labs (TF-036–TF-045)

Phase 6 of TF-EXPANSION-006. Every one of the ten new labs was run for
real through the platform's own API, against a real sandbox container,
with a genuine fix typed and executed by hand — not a fixture, not a
mocked check.

## Isolation

An isolated stack was brought up under `COMPOSE_PROJECT_NAME=jtt-006-incidents`,
distinct ports (postgres 55460, api 44160, terminal 44161, web 33160), its
own Docker network and PostgreSQL volume. `docker-compose.runtime.yml` was
layered on top of the base `docker-compose.yml` specifically to flip
`TERRAFORM_PROVIDER_ENABLED` on (it is `false` in the base file for every
track that needs a dedicated runtime overlay) and point
`TERRAFORM_SANDBOX_IMAGE` at `jumptotech/lab-terraform:latest`, unmodified
— no image rebuild was performed or needed, since none of the ten labs
require a provider not already baked into the existing offline mirror.

A placeholder `infrastructure/kind/generated/kubeconfig-internal.yaml` was
created because the api container's startup reads that bind-mounted file
unconditionally even when the Kubernetes provider is unused; a one-line
file produced `EISDIR`, and a file missing the cluster's `name:` field
produced `clusters[0].name is missing` — both genuine startup-validation
errors, resolved with a minimal but structurally complete placeholder
kubeconfig. Both this file and the freshly generated `.env`
(`scripts/ensure-dev-secrets.sh`) were deleted at teardown.

The two other projects already running on this machine
(`jumptotech-career-ai`, `career-ai-beta-test`) were confirmed unaffected
at both the start and the end of this work (`docker compose ls`,
`docker ps`) — their containers, ports, and networks were never touched.

Authentication used the API's own development-identity header
(`Authorization: Developer tf006tester`), the intended mechanism for
exactly this kind of local testing (`mode: "development"`, no browser
OIDC configured).

## Method, identical for all ten labs

1. `POST /api/labs/<ID>/start` — a real session, a real sandbox container
   created fresh from `jumptotech/lab-terraform:latest`, real starter
   files seeded via the lab's own `setup.files`.
2. `POST /api/sessions/<sessionId>/check` with nothing done — confirming
   every one of the lab's requirements genuinely fails against the
   as-seeded starter state, not just that the lab loads.
3. A genuine fix, typed and executed by hand inside the real container
   via `docker exec` — the actual `terraform init`/`apply`/`plan` commands
   a student would run, never a pre-fabricated "correct" state injected
   directly.
4. `POST /api/sessions/<sessionId>/check` again — confirming **LAB
   PASSED** with every check `pass`.
5. `GET /api/me/progress` — confirming the completion is durably recorded.
6. `DELETE /api/sessions/<sessionId>` — confirming the session ends and
   the sandbox container is actually removed (`docker ps` afterward).

## Results

| Lab | Rejected (nothing done) | Passed (genuine fix) | Notable live confirmation |
|---|---|---|---|
| TF-036 | 11/11 fail | 11/11 pass | `timeout 5` genuinely bounded the stuck provisioner; apply completed in ~5s real wall-clock time |
| TF-037 | 7/7 fail | 7/7 pass | `terraform init` genuinely failed first with the unresolvable `~> 4.0` constraint, then succeeded after the one-line fix |
| TF-038 | 8/8 fail | 8/8 pass | Original 3-instance apply, then a real `terraform plan` showing exactly "0 to add, 0 to change, 1 to destroy" after the `moved`-block migration — the destructive-replacement risk and its fix both observed directly |
| TF-039 | 3/3 fail | 3/3 pass | `terraform init` genuinely failed on the duplicate address, then succeeded after merging; applied content matched the predicted alphabetical `jsonencode` ordering exactly |
| TF-040 | 5/5 fail | 5/5 pass | The real `Cycle: local_file.secondary, local_file.primary` error (reproduced again live, not just during design), then both resources created in the same apply with no ordering dependency between them |
| TF-041 | 9/9 fail | 9/9 pass | Real CLI output showed the plaintext password before the fix and `<sensitive>` after it |
| TF-042 | 9/9 fail | 9/9 pass | `terraform workspace list` found both pre-seeded workspaces with no prior `workspace new`; the real apply's own output showed `environment_name = "staging" -> "production"` and `replica_count_output = 2 -> 6` |
| TF-043 | 3/3 fail | 3/3 pass | `terraform init` genuinely failed with the checksum-mismatch error against the planted wrong hash, then succeeded with a freshly regenerated one |
| TF-044 | 4/4 fail | 4/4 pass | `manifest_replicas` read `0` before the key fix and `3` after it, in real CLI output |
| TF-045 | 14/14 fail | 14/14 pass | Purely file-based (no `terraform` binary involved); every required section and fact checked individually before and after |

## Outcome

`GET /api/me/progress` after all ten runs: `overall.completed` 0 → 10,
every `TF-036` through `TF-045` entry `COMPLETED` with `completionCount: 1`
— durable persistence confirmed. `docker ps --filter name=jtt-lab-` showed
zero containers after all ten `DELETE` calls — no leftover sandbox
containers at any point this was checked.

**No platform defects were found during this run.** This is stated
plainly as a real finding, not an assumption: TF-EXPANSION-005A's
equivalent live run against 8 of the original 35 labs found two real
platform defects (a `terraform_initialized` false-negative for
builtin-only configs, and a 500 crash on multi-dot file suffixes). Neither
recurred here, and no new defect of either kind — or any other kind — was
observed across all ten new labs' full start→reject→fix→pass→cleanup
cycles.

## What this does and does not establish

This confirms each lab's mechanism, starter state, and grading are
genuinely wired together correctly through the real platform, for the one
representative fix path tried per lab. It does not constitute exhaustive
testing of every possible incorrect submission shape (that is the fixture
suite's job — see `services/verifier/test/terraform-tf0*.test.ts`, which
does cover incorrect/incomplete/vague/hardcoded submissions per lab) or of
concurrent-session load (out of scope for this task). It is the same
depth of confirmation TF-EXPANSION-005A established for its own
representative subset, extended here to all ten of this task's labs
rather than a subset, since ten is a small enough number to cover
completely.
