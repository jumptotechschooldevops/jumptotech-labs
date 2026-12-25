# Remaining 40 Labs Roadmap (CYB-021 through CYB-060)

> Original planning snapshot. See [curriculum through CYB-040](14-curriculum.md) for delivered scope and remaining work.

**Design and curriculum specification.** Not yet implemented. Organized by
what each group needs before it can be built, so engineering can pick up the
next feasible batch without re-deriving this analysis.

Reserved range: `CYB-021`–`CYB-060` (40 labs; `CYB-001`–`CYB-020` are built
and live — see [06-first-20-labs-report.md](06-first-20-labs-report.md)).

## A — Immediately implementable (same pattern as CYB-001–020, `provider: linux`, no platform change)

No blocker beyond writing the lab. ~16 labs.

| Topic | Labs (suggested count) | Notes |
|---|---|---|
| Vulnerability management | 4 | Reading scanner-style output (seeded, synthetic), prioritizing CVEs by CVSS-like score, patch verification by checking an installed-version worksheet answer against a seeded package manifest |
| Compliance fundamentals | 3 | Reading a control framework excerpt (seeded, synthetic — not a real framework's copyrighted text verbatim), mapping a finding to a control, writing a remediation worksheet |
| Security monitoring (log pipeline literacy, not live Sentinel) | 3 | Reading a seeded "SIEM export" (plain log/CSV), building a query-like worksheet answer by hand — teaches the *reasoning* a KQL query encodes without claiming to run Sentinel |
| Security log correlation (deeper than CYB-017) | 3 | Three-or-more-source correlation, time-window reasoning, false-positive elimination |
| SOC interview challenges (capstone-style, mixed evidence) | 3 | Timed, multi-part, reusing the CYB-010/015/020 capstone pattern at higher difficulty |

## B — Needs verifier improvement (new requirement type, or an existing one extended)

A new Zod schema type + handler + unit tests + the totality-test update
`docs/verifier-requirement-vocabulary.md` describes. Each is a real but
bounded addition — none needs a new sandbox provider.

| Candidate requirement | Why existing types don't cover it | Unlocks |
|---|---|---|
| `file_contains_ordered` (or similar) | `file_contains` is substring membership with no order guarantee — CYB-012's own limitation (see [05](05-cybersecurity-architecture.md), [09](09-verification-coverage.md)) | Firewall-policy-ordering labs that actually verify first-match-wins correctness, not just presence |
| `file_json_path` / structured-log field check | Every log in CYB-001–020 is plain text by design; a SIEM-literacy lab benefits from checking one field of a JSON log line without a full-file string match | Security monitoring labs reading realistic JSON-formatted log exports |
| `network_connection_blocked` (active check, not config-presence) | `port_not_listening` checks the local socket, not whether a specific remote peer is actually refused — CYB-020's firewall-block check is config-presence (`file_contains`), not an active connectivity proof | A lab that proves a block actually works, not just that the right line exists |

## C — Needs sandbox improvement

| Need | Why | Candidate labs |
|---|---|---|
| A second container on the session's own segment (the existing `peer: true` environment field, used by some Networking-track labs) applied to a Cybersecurity scenario | Today's 20 labs are intentionally single-host; a network-segmentation or lateral-movement lab that is actually true (not just described in a config file, as CYB-014 is) needs a second reachable host | 2–3 lateral-movement / segmentation-enforcement labs |
| A real local DNS resolver students can configure | CYB-013 reads a seeded log; a lab that has the student actually configure resolution policy needs more than a log file | 1–2 DNS-defense labs |

## D — Needs Windows infrastructure (no existing provider supports this)

None of `kubernetes | linux | docker | terraform | aws | ansible | cicd`
(`LAB_PROVIDERS`, `services/lab-orchestrator/src/providers/catalog.ts`) is a
Windows sandbox. This is the largest genuinely blocked category.

| Topic | Why blocked | Labs needed (estimate) |
|---|---|---|
| Windows Security fundamentals | No Windows provider exists | 4 |
| Active Directory fundamentals | No AD-capable provider; a real AD lab needs a domain controller, which is a different infrastructure investment than any existing provider | 6 |
| Identity and Access Management (Windows/AD-specific; the existing AWS IAM labs already cover the cloud-IAM half) | Same blocker | 3 |

**Do not build a "simulated AD" lab that claims to be Active Directory** — the
task is explicit that simulated exercises must not claim to be live Microsoft
Sentinel or Active Directory environments. If a stand-in is built before a
real Windows provider exists, it must be labeled clearly as a textual
simulation (e.g., a seeded LDIF-style export a student reads and reasons
about), the same honest framing CYB-013's "SIEM-literacy" entries in group A
already use for log pipelines.

## E — Needs external cloud resources (explicitly out of scope per this task's working rules)

| Topic | Why blocked | Notes |
|---|---|---|
| Microsoft Sentinel (live) | Requires a real Azure tenant and Sentinel workspace | Could only ever be simulated locally; see the labeling rule in group D |
| KQL (live, against real data) | Same — KQL syntax itself could be taught as "write a worksheet answer in KQL-like syntax," which is group A, but *running* KQL against Sentinel is group E | A syntax-literacy lab is group A; a live-query lab is not buildable without Azure access, which this task was explicitly told not to use |
| Cloud Security beyond the existing AWS track | AWS access is explicitly out of scope for this task ("Do not access AWS") | Candidate labs can reuse the existing `aws` track's simulated, no-credential model (`docs/aws-track-architecture.md`) once scoped — not blocked by infrastructure, just not scoped in this pass |

## F — Final defensive capstone investigations

Best built last, once groups A–C exist to draw evidence patterns from. 4–6
labs combining multiple modules' techniques into a single multi-hour
investigation, following the CYB-010/CYB-015/CYB-020 capstone pattern at
increasing scope. No new blocker beyond "build groups A–C first."

## Suggested next batch

Group A in full (≈16 labs) is the highest-value, zero-blocker next step —
it reaches `CYB-036` with no platform change required, using exactly the
pattern already proven and tested in this pass.
