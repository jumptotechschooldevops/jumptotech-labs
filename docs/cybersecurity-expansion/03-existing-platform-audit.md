# Existing Platform Audit — CYBER-EXPANSION-001 Phase 0

**Record.** Audited at commit `0503267b` (branch `feat/cybersecurity-labs`), 2026-12-24.
Describes the platform as it stood before any cybersecurity-track work began.

## Repository architecture

- Monorepo, npm workspaces: `apps/api`, `apps/web`, `services/lab-orchestrator`,
  `services/verifier`, `services/progress`, `services/sandboxd`,
  `services/terminal`, `services/observability`, `test-support`, `e2e`.
- `labs/<track>/<slug>/lab.yaml` is the single source of truth for a lab —
  loaded at runtime by the API, served to the frontend, and read by the
  verifier. Nothing about a lab is hardcoded in React.
- `labs/<track>/track.yaml` is optional presentation metadata (`title`,
  `tagline`, `order`) — a track exists because labs declare `track:`, not
  because of this file.
- `labs/learning-paths/*.yaml` holds learning-path definitions and the shared
  skill catalog (`skills.yaml`).

## Existing tracks (before this task)

| Track | Directory | Lab count (pre-task) |
|---|---|---|
| Linux | `labs/linux/` | 17 |
| Networking | `labs/networking/` | 9 |
| AWS | `labs/aws/` | — (see `docs/aws-*` specs) |
| Kubernetes | `labs/kubernetes/` | — |
| Docker | `labs/docker/` | — |
| Terraform | `labs/terraform/` | — |
| Ansible | `labs/ansible/` | — |
| CI/CD | `labs/cicd/` | — |
| Computer Science Fundamentals | `labs/cs/` | — (foundational, no certification mapping) |

Total catalog size before this task: **117 labs** (confirmed by
`npm run validate:labs`, which reported 137 after this task's 20 additions:
137 − 20 = 117).

## Verification engine

- `services/verifier` implements one handler per requirement type. The
  registry (`services/verifier/src/registry.ts`) is a mapped type total over
  the schema's requirement union — a schema type with no handler is a
  **compile error**, and a handler with no schema type fails
  `shared-core-contract.test.ts`. The vocabulary cannot silently drift.
- The requirement schema (`services/lab-orchestrator/src/requirements.ts`)
  defines ~190+ requirement types across every track. The ones this task's
  labs needed already existed: `file_exists`, `file_contains`, `file_content`,
  `file_content_absent`, `file_key_value`, `file_mode`, `file_owner`,
  `file_group`, `directory_exists`, `path_absent`, `process_running`,
  `process_not_running`, `user_exists`, `group_exists`, `user_in_group`,
  `command_exit_code`, `command_output`. **No new verifier handler was
  needed** to build the first 20 Cybersecurity labs — see
  [09-verification-coverage.md](09-verification-coverage.md).
- `VERIFIER_COMMANDS` is a closed allowlist of read-only inspection binaries
  (`ps`, `grep`, `stat`, `getent`, etc.) a `command_output`/`command_exit_code`
  requirement may name. No lab can name a mutating command.

## Sandbox architecture

- `LAB_PROVIDERS = ['kubernetes', 'linux', 'docker', 'terraform', 'aws',
  'ansible', 'cicd']`. Every Cybersecurity lab uses `provider: linux` — a
  disposable, single-occupancy Linux container per session, with
  passwordless `sudo` for the `student` account (the same model `LINUX-003`,
  `LINUX-015` and others already use for privileged labs).
- Lab content is seeded via `setup.seed_scripts` — shell scripts shipped in
  the lab's own directory, run as root inside the session's own container
  before the terminal opens. This is the same mechanism `LINUX-007` uses to
  seed its payments log, and every Cybersecurity lab reuses it unchanged.

## Learning paths

- `FLAGSHIP_LEARNING_PATH_ID = 'devops-engineer'`
  (`services/lab-orchestrator/src/catalog-validation.ts`). A hard, CI-enforced
  rule: **every lab registered in the catalog must be placed in the flagship
  path exactly once**, or `validateCatalog` reports a `LEARNING_PATH_COVERAGE`
  error and the build fails. This is the rule referenced in the task
  objective "investigate existing requirements that place every laboratory
  into the DevOps learning path." See
  [05-cybersecurity-architecture.md](05-cybersecurity-architecture.md) for how
  this task satisfies it without making Cybersecurity a mandatory DevOps
  skill.
- A learning path's own stage order is also pinned by a literal assertion in
  `services/lab-orchestrator/test/learning-paths.test.ts`
  (`'arrange the DevOps Engineer path in the intended stage order'`) — adding
  a stage requires updating that one array, which this task did.

## Student progress, catalog registration, testing infrastructure

- `services/progress` tracks per-student completion; it reads lab ids from
  the catalog and is agnostic to track — no track-specific code exists there.
- Catalog registration is automatic: any `labs/<track>/<slug>/lab.yaml` that
  parses is registered. `npm run validate:labs` (`scripts/validate-labs.ts`)
  runs the same `validateCatalog` pass CI runs, locally, with no Docker or
  Kubernetes dependency.
- Test layout: `services/lab-orchestrator/test/` (schema, catalog, learning
  paths), `services/verifier/test/` (per-requirement-type unit tests plus
  per-lab positive/negative fixtures for some tracks), `apps/api/test/`
  (HTTP contract), `apps/web/test/` (React/rendering), `e2e/` (Playwright,
  real browser).

## Lab IDs and capabilities identified for reuse (Phase 1 candidates)

Confirmed by reading each `lab.yaml` directly — see
[01-first-assignment.md](01-first-assignment.md) and
[02-instructor-guide.md](02-instructor-guide.md) for the verified objectives,
prerequisites and durations of `LINUX-001`, `LINUX-002`, `LINUX-003`,
`LINUX-004`, `LINUX-006`, `LINUX-007`, `NET-002`, `NET-003`, `NET-006`, and
`NET-008`. All ten exist, all ten load without error, and none needed any
change to serve the first assignment.
