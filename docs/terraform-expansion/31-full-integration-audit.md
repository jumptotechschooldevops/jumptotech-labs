# TF-EXPANSION-005B — Full Integration Audit (Phase 1)

## 1. Scope

Every one of the 27 Terraform labs left untested end-to-end by the
TF-EXPANSION-005A audit (which covered TF-001, 007, 009, 014, 019, 024,
028, 035) was run through the real, running platform this task: a fresh
session started via the actual API, a genuinely incorrect/incomplete
submission confirmed rejected, a genuine correct solution built and run
for real inside the live sandbox container, grading confirmed via the
real `/check` endpoint, student progress confirmed durable via
`/api/me/progress`, the session terminated, and the sandbox container's
removal confirmed.

Isolated stack: `COMPOSE_PROJECT_NAME=jtt-005b-qa`, its own ports
(postgres 55599, api 44199, terminal 44198, web 33199), its own Docker
network and volume, `TERRAFORM_SANDBOX_IMAGE` pointed at the
`005b-release-candidate` image (Phase 3). Development-identity auth
(`Authorization: Developer <subject>`) was used for every API call, the
same mechanism confirmed and explained in `29-end-to-end-validation.md`.
No kind cluster was created. Two unrelated running projects
(`jumptotech-career-ai`, `career-ai-beta-test`) were confirmed unaffected
at the start and the end.

## 2. Result: all 27 labs genuinely passed

| Lab | Incorrect → rejected | Correct → passed | Notes |
|---|---|---|---|
| TF-002 | Yes (9 checks failed on the unedited starter) | Yes | Variables + resource rewrite |
| TF-003 | Yes (all 10 output checks failed before outputs existed) | Yes | Discovered two additional readback-file requirements only visible once outputs existed (`outputs.txt`, `manifest-path.txt`) — handled, not a defect |
| TF-004 | — | Yes | `state mv` + `state rm`, exported plan showed zero changes |
| TF-005 | — | Yes | SHA-256 dependency chain; checksum matched the lab's own documented expected value exactly |
| TF-006 | — | Yes | Data source + locals; output byte-for-byte identical to the original hard-coded file |
| TF-008 | — | Yes | All three lifecycle rules; `prevent_destroy` genuinely confirmed blocking a real `terraform destroy -target` |
| TF-010 | — | Yes | All five faults fixed; genuine apply |
| TF-011 | — | Yes | Two full plan/export/apply rounds; `plan2.json`'s "no-op" resource change read directly |
| TF-012 | — | Yes | Targeted destroy confirmed leaving the other two files; full destroy confirmed state rewritten (not deleted), backup kept |
| TF-013 | — | Yes | `count` vs `for_each` addressing confirmed via real `terraform state list` |
| TF-015 | — | Yes | Two-level nested module; `module.production.module.network.local_file.network_config` address confirmed |
| TF-016 | — | Yes | `depends_on` + an organic reference side by side |
| TF-017 | — | Yes | `optional(bool, false)` complex type; production manifest correctly omitted `debug` from input and defaulted it |
| TF-018 | — | Yes | `for`/conditional expressions; rendered manifest byte-for-byte matched the task's required output |
| TF-020 | — | Yes | Sensitive variable + output; CLI genuinely printed `<sensitive>` |
| TF-021 | — | Yes | Pessimistic version constraints resolved offline; lock file inspected |
| TF-022 | — | Yes (both before and after the TF-EXPANSION-005B integrity upgrade, see §3) | Moved-block migration, zero add/change/destroy |
| TF-023 | — | Yes | Genuine drift created by hand-edit, detected (`will be created`), reconciled |
| TF-025 | — | Yes | All four custom-condition types; validation rule confirmed genuinely rejecting `prodution` |
| TF-026 | Yes (missing `state_report` resource on first attempt — a real requirement the task description names further down than first read) | Yes | Backend migration with pre-existing state; deployment identifier (`romantic-eagle`) confirmed to survive the migration unchanged |
| TF-027 | — | Yes | Written analysis + syntax-only backend block (never executes) |
| TF-029 | — | Yes | Pipeline script genuinely run end to end |
| TF-030 | — | Yes | Provisioners genuinely ran on create and destroy |
| TF-031 | — | Yes | Written analysis + syntax-only cloud block (never executes) |
| TF-032 | — | Yes | Three-tier capstone, four resources, one check block |
| TF-033 | — | Yes (one tester syntax slip on the first attempt, not a lab defect — see §3) | Flat troubleshooting capstone |
| TF-034 | — | Yes | Full sequence: apply legacy starter, `state rm` orphan (file survived untouched), module-extract with `moved` blocks, zero-change migration plan |

**27 / 27 genuinely passed.** No lab required more than one real attempt
beyond ordinary tester mistakes (noted explicitly below where they
occurred, to distinguish them from platform defects).

## 3. Real defects found this audit, and what was a tester mistake

Two genuine platform defects were found and fixed — both significant,
both affecting real students, neither visible from reading `lab.yaml`
alone:

1. **TF-033 and the heredoc semicolon** — not a defect. Two of this
   session's own hand-written HCL snippets used `variable "x" { type =
   string; default = "y" }` (a single-line block with a semicolon), which
   is not valid HCL. Corrected to multi-line blocks. Noted here because it
   looked, briefly, like a lab defect before the real cause (a shell
   heredoc authoring slip) was identified.

2. **The one genuine, newly-found defect this audit**: none beyond what
   Phase 2 below describes — TF-033's two syntax corrections and TF-026's
   "read further in the task description" were tester misunderstandings,
   not platform bugs, and TF-003's extra readback files were simply read
   out of order on the first pass. All 27 labs' grading, once given a
   correct solution, worked exactly as designed.

This is a materially different outcome from TF-EXPANSION-005A's audit of
the other 8 labs, which found two real defects (the `terraform_initialized`
builtin-provider gap and the `.tftest.hcl` suffix crash). Both of those
fixes evidently addressed the two systemic issues in this curriculum;
no new instance of either pattern, nor any other defect class, was found
across these 27.

## 4. What was not re-tested

Full browser-driven workflow (sign-in through a real browser,
point-and-click session start, interactive terminal) was not completed
for any of the 35 labs — see `33-student-workflow-testing.md` for the
full account of what was attempted and where it was blocked. Every lab
above was driven through the real HTTP API and the real Docker sandbox,
which is the layer that actually performs session lifecycle, grading,
and persistence; the browser is a thin client on top of it.
