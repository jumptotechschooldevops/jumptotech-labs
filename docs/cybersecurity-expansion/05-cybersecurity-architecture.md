# Cybersecurity Track Architecture

> Historical snapshot. See the [updated live audit](13-live-audit.md) for corrections and current grading.

**Design and curriculum specification.** Describes the architecture built for
CYBER-EXPANSION-001 Phase 2–3. Read as the current design; it was fully
implemented and validated in this same task (see
[10-test-results.md](10-test-results.md)), so it is also accurate as a record
as of 2026-12-24.

## Decision: reuse the existing platform entirely

No new authentication system, database, dashboard, sandbox provider, or
progress tracker was built or considered. The Cybersecurity track is:

- a new value of `track:` (`cybersecurity`) inside the existing lab schema;
- 20 new `labs/cybersecurity/cyb-0NN-slug/lab.yaml` files, each using
  `environment.provider: linux` — a sandbox kind the platform already runs;
- a new `labs/learning-paths/cybersecurity-analyst.yaml` learning path;
- four new entries in the shared `labs/learning-paths/skills.yaml` catalog;
- one new stage inside the existing `devops-engineer.yaml` flagship path (see
  below for why);
- one new entry in `OFFICIAL_DOC_HOSTS`
  (`services/lab-orchestrator/src/lab-definition.ts`) naming the standards
  bodies this track cites (NIST, MITRE ATT&CK/CWE, CISA, CIS, IANA, FIRST,
  the OpenSSH/Linux manual pages);
- two pre-existing test files updated for the new content (see
  [10-test-results.md](10-test-results.md)).

Nothing in `services/verifier`, `services/sandboxd`, `services/progress`,
`apps/api` route logic, or `apps/web` component logic was touched. Every
requirement type the 20 labs use already existed.

## Lab IDs

`CYB-001` through `CYB-020` (reserved range `CYB-001`–`CYB-060` per the task;
`CYB-021`–`CYB-060` are the roadmap in
[08-60-labs-roadmap.md](08-60-labs-roadmap.md), not yet built).

## The flagship-path placement rule, and how this track satisfies it without being forced into DevOps

`FLAGSHIP_LEARNING_PATH_ID = 'devops-engineer'`
(`catalog-validation.ts`) enforces, at CI build time, that **every lab in the
catalog is placed in the DevOps Engineer path exactly once** — there is no
opt-out for a track that is not actually a DevOps skill. Three choices were
available:

1. Weaken or special-case the validator to exempt a track. Rejected: this is
   a platform-wide invariant other tracks rely on, and a special case for one
   track is exactly the kind of drift the rule exists to prevent.
2. Place all 20 labs as ordinary, non-optional entries in `devops-engineer`.
   Rejected: this genuinely would force a security-analyst specialism into
   the DevOps curriculum, which the task explicitly said to avoid.
3. **Add a new stage to `devops-engineer` with every Cybersecurity lab marked
   `optional: true` except one** (the schema requires at least one
   non-optional/"core" lab per stage that has labs —
   `catalog-validation.ts`'s `checkLearningPaths`), **and build a separate,
   dedicated `cybersecurity-analyst` learning path** as the actual intended
   home for a security-analyst student.

Choice 3 was made. The new `cybersecurity` stage in `devops-engineer.yaml`
sits between `devsecops` and `production-engineer`; its own comment block
explains exactly why it exists and names the dedicated path a security
student should follow instead. `CYB-001` is the one required lab (a student
who dips into the stage completes one concrete thing); `CYB-002`–`CYB-020`
are `optional: true`.

The dedicated path, `cybersecurity-analyst`, is the one described to
students and instructors as "the Cybersecurity track." It is not the
flagship and does not need to place every catalog lab — it places exactly
the labs relevant to a Security Analyst / SOC Analyst Tier 1 / Security+ /
ISC2 CC / SC-200 outcome, including the existing Linux and Networking labs
reused for foundations (see
[04-existing-labs-reuse-matrix.md](04-existing-labs-reuse-matrix.md)).

## Stage structure of `cybersecurity-analyst`

| Stage | Labs | Why it exists |
|---|---|---|
| `linux-foundations` | LINUX-001–004 | Shell basics every later lab assumes |
| `networking-foundations` | NET-002–006, LINUX-005–007 | Addressing, layers, sockets, and the log-reading pattern every Cybersecurity-track log lab repeats |
| `security-fundamentals` | CYB-001–005 | Risk identification, CIA triad, first log/account investigations |
| `linux-security` | CYB-006–010 | SSH/sudo hardening, process investigation, first multi-stage capstone |
| `network-security` | CYB-011–015 | Traffic/firewall/DNS/segmentation, second capstone |
| `soc-operations` | CYB-016–020 | Alert triage, correlation, phishing, timeline, final capstone |

## Support for existing platform features

| Feature | How the Cybersecurity track supports it |
|---|---|
| Authentication | Unchanged — labs are ordinary catalog entries, no auth-adjacent code touched |
| Student dashboard | Unchanged — reads the catalog, which now includes 20 more labs automatically |
| Lab catalog | Automatic registration from `labs/cybersecurity/*/lab.yaml` |
| Sandbox sessions | `provider: linux`, identical isolation model to every other Linux-track lab |
| Automated grading | Existing verifier requirement types only — see [09-verification-coverage.md](09-verification-coverage.md) |
| Progress tracking | Unchanged — track-agnostic by design |
| Completion history | Unchanged |
| Difficulty levels | `beginner` (6 labs), `intermediate` (10 labs), `advanced` (4 labs: CYB-010, CYB-015, CYB-019, CYB-020 — the module capstones) |
| Hints | Every lab has a 3-level progressive hint ladder, validated against the platform's "never a copy-pasteable solution" rule |
| Learning paths | One dedicated path + one optional stage in the flagship, as above |

## Known limitation accepted for this phase

`CYB-012`'s firewall-policy requirement checks *presence* of the four correct
rule lines via `file_contains`, not their *order* — the schema's
`file_contains` requirement type is a substring-membership check and does not
express line ordering. The lab's task and story teach first-match-wins
evaluation order correctly; the automated grade cannot currently verify a
student actually fixed the order, only that the right lines and nothing
wrong exist in the file. This is documented, not hidden — see
[09-verification-coverage.md](09-verification-coverage.md) for the full list
of such limitations and what a future requirement type would need to close
it.
