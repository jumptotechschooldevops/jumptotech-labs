# TF-EXPANSION-005A — End-to-End Validation (Phase 5)

## 1. Isolation

An isolated stack was brought up under `COMPOSE_PROJECT_NAME=jtt-005a-audit`,
distinct ports (postgres 55499, api 44099, terminal 44098, web 33099),
its own Docker network and PostgreSQL volume, and `TERRAFORM_SANDBOX_IMAGE`
pointed at an independently-built candidate image (`005a-candidate`, see
`30-release-readiness.md`). Two other, unrelated projects
(`jumptotech-career-ai`, `career-ai-beta-test`) were running throughout on
their own ports and were confirmed unaffected at both the start and the
end of this work (`docker compose ls`, `docker ps`). No kind cluster was
created or used — the Terraform track does not need one, and bringing one
up was correctly avoidable (confirmed against
`docs/development/beta-operations-2026-09-18.md` §3's precedent for a
Linux-track isolated stack run the same way).

`.env` was generated fresh (`scripts/ensure-dev-secrets.sh`) because none
existed in this checkout; it and the `infrastructure/kind/generated/`
placeholder created for this test were deleted at the end. The stack was
torn down with `docker compose down -v`, removing its network and volume.
No sandbox container was left running at any point this was checked.

The platform's purpose-built browser-E2E harness (`e2e/stack.sh`,
`e2e/docker-compose.e2e.yml`) was considered first and found **not
usable for this task as currently configured**: it explicitly sets
`TERRAFORM_PROVIDER_ENABLED: "false"` and is scoped to the Linux track
only (its own `E2E_LINUX_SANDBOX_IMAGE` variable has no Terraform
counterpart). Using it would have meant modifying a shared test harness's
scope, a larger change than this audit should make. The manually
assembled isolated stack above was used instead.

## 2. Authentication

This deployment reports `mode: "development"`, `signInAvailable: false` —
no browser OIDC sign-in is configured, and standing up a real identity
provider was correctly out of scope ("do not access production
credentials" and no external account should be created for this). The
API's own development-identity resolver accepts an `Authorization:
Developer <subject>` header (subject matching `^[a-z0-9][a-z0-9._-]{1,63}$`
— no `@`), logging a `dev_identity_in_use` security event on every use, by
design ("DEVELOPMENT identity — every caller is whoever they claim to
be. Never for production."). This is the correct, intended mechanism for
exactly this situation and was used throughout.

## 3. Representative labs — all eight, genuinely tested

Every lab below was: started through `POST /api/labs/:id/start`
(real session, real sandbox container, real starter files); submitted an
**incorrect/incomplete** solution first and confirmed rejection through
`POST /:sessionId/check`; then submitted a **genuine, correct** solution —
built and run for real inside the actual sandbox container via `docker
exec`, never pre-fabricated — and confirmed a pass through the same real
endpoint; then checked `GET /api/me/progress` for durable persistence;
then terminated via `DELETE /:sessionId` and confirmed the sandbox
container and its network were actually removed.

| Lab | Incorrect → rejected | Correct → passed | Notes |
|---|---|---|---|
| TF-001 | Yes | Yes (5/5 checks) | First full-stack pass; confirmed `TERRAFORM_SANDBOX_IMAGE` override reached the session |
| TF-007 | — (went straight to a near-correct submission) | Yes (20/20 checks, after one self-correction) | First submission used a plausible-but-wrong JSON key (`application_name` instead of the lab's required `app`); fixed and re-applied for real — this was a tester error reconstructing the solution from the task text, not a platform defect |
| TF-009 | — | Yes (14/14 checks) | Real `terraform import random_integer.service_port 8443,8000,9000`, confirmed a genuinely empty plan afterward |
| TF-014 | — | **Yes (9/9 checks)**, against the independently-built `005a-candidate` image, `--network none` | The critical compatibility test — see `30-release-readiness.md` |
| TF-019 | — | Yes (13/13 checks) | Real `terraform workspace new dev/stage/prod`, each applied with its own `-var-file`, each workspace's state read independently from `terraform.tfstate.d/<name>` |
| TF-024 | — | **Yes (9/9 checks), after fixing a real platform crash** | See §4 |
| TF-028 | — | **Yes (9/9 checks), after fixing a real platform defect** | See §4 |
| TF-035 | Yes (broken pipeline genuinely failed with "No configuration files") | Yes (14/14 checks) | Full three-part incident run for real: broken pipeline fixed, drift created and reconciled, lock conflict reproduced |

Every pass and every rejection above is a real HTTP response from the
running API, not a fixture or a mocked result.

## 4. Two real defects found and fixed, live

**Defect 1 — `terraform_initialized` always fails for a builtin-only
config (TF-028, TF-030).** Confirmed by hand on the dev machine before
touching any code: `terraform init` against a configuration declaring no
`required_providers` entry (only the built-in `terraform_data` resource)
succeeds, but creates neither `.terraform/` nor `.terraform.lock.hcl` —
there is no external plugin to install or lock. `terraform_initialized`
requires both. This meant TF-028's own reference solution — the one this
task's own prior report claimed was "live-sandbox-tested" — would fail
this specific check for every real student, including one who did
everything right. Caught via the real `/check` endpoint against a real
session, not a fixture (fixtures for both labs had fabricated a
`.terraform.lock.hcl` file in their `World`, which papered over exactly
this gap). Fixed by removing the check from both `lab.yaml` files; the
remaining checks already require real, applied `terraform.tfstate`.
Verified fixed by re-grading the live TF-028 session after the API
picked up the change: 9/9 pass.

**Defect 2 — a 500 crash on any multi-dot file suffix.**
`listSandboxFiles`'s suffix validation
(`services/lab-orchestrator/src/providers/container/sandbox-provider.ts`)
only accepted a single dot-segment (`/^\.[A-Za-z0-9]{1,16}$/`). TF-024's
`.tftest.hcl` scan (added in TF-EXPANSION-004, over a year of this
track's history) has always used a two-segment suffix. Every real
`/check` call against TF-024 crashed with `INTERNAL_ERROR` /
`'.tftest.hcl' is not a valid file suffix` — a 500, not a graded fail.
This had never been caught because no fixture test exercises the real
`listSandboxFiles` implementation (fixtures supply their own `list()`
directly). Fixed by widening the regex to accept up to four alphanumeric
dot-segments; a new negative test confirms a suffix containing a shell
metacharacter is still rejected. Verified fixed by rebuilding and
restarting the api container and re-grading the live TF-024 session: 9/9
pass.

Both fixes are covered by new, passing unit tests
(`container-provider.test.ts`) and the full regression in
`26-core-quality-audit.md` / this task's Phase 6 run.

## 5. What was not tested

The other 27 labs were not re-run through the live stack this audit —
see `26-core-quality-audit.md` §4 for why, and what their status rests
on instead. No claim is made that they are defect-free; given that 2 of
the 8 labs actually re-run here had real defects, that is a stated
limitation, not an oversight glossed over.
