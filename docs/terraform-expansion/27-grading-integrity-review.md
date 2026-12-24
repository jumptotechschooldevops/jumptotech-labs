# TF-EXPANSION-005A — Grading Integrity Review (Phase 2)

## 1. The question

TF-EXPANSION-005 claimed Priority 4 ("trusted `terraform test` execution")
was resolved by having the student run
`terraform test -json > test-results.json` themselves and having the
verifier read that file. This review asks, plainly: is that trusted? And
if not, can genuine trusted execution be implemented within the existing
sandbox architecture without weakening it?

## 2. `test-results.json` is not trusted evidence

`test-results.json` is a plain file in the student's own sandbox, which
the student has full shell access to. Nothing in the verifier
distinguishes:

- a file genuinely produced by `terraform test -json`, from
- `echo '{"type":"test_summary","test_summary":{"status":"pass","passed":5,"failed":0,"errored":0,"skipped":0}}' > test-results.json`,
  typed by hand, with `terraform test` never run at all.

Confirmed directly: both inputs satisfy every one of the three checks
added in TF-EXPANSION-005 (`file_exists`, `file_content` for
`"type":"test_summary"`, `file_content` for the pass-summary substring).
The checks are real, but what they verify is "this file contains this
text," not "this execution happened."

**This does not mean the checks are worthless.** TF-024's *other*
requirements — `terraform_test_suite_declared` and
`terraform_test_run_declared` — re-parse the student's real `.tftest.hcl`
file as HCL and genuinely require five specific named `run` blocks, the
right `command` on each, real (non-`true`) assertion conditions, and
`expect_failures` on the negative scenarios. A student cannot satisfy
those by writing prose; they have to write a test file whose structure is
correct. The `test-results.json` checks sit *alongside* that real
structural grading, not in place of it — but TF-EXPANSION-005's framing
("resolved... Priority 4") claimed more rigor than three checks on a
self-reported file provide, and that claim is corrected here.

## 3. Could the verifier trigger `terraform test` itself, instead?

Investigated directly against the actual code, not reasoned about in the
abstract.

`services/lab-orchestrator/src/requirements.ts` defines
`VERIFIER_COMMANDS` — the fixed allow-list a sandbox provider's
`inspectionCommands` may draw from (`ps`, `ss`, `cat`, `stat`, `test`,
`grep`, …). The comment directly above it states the invariant the whole
mechanism is built on:

> All of them read state; none of them mutate it.

`terraform test` does not fit that invariant. Its `command = apply` run
blocks genuinely create and destroy real resources inside the sandbox,
and — because this track's own TF-030 teaches exactly this — a `run`
block's underlying resource can carry a `local-exec` provisioner, meaning
a `.tftest.hcl` file can embed arbitrary shell commands that execute as a
direct, immediate side effect of running the test suite. If the
*verifier* were the one invoking `terraform test` (via
`inspectSandbox`), the verifier itself would become the trigger for
arbitrary student-authored command execution — not merely a reader of
effects the student already caused under their own authority by typing
`terraform apply` in their own terminal.

That is a materially different trust boundary, not a bounded extension of
an existing one. `inspectSandbox`'s own doc comment already draws this
exact line for a different case (`runSandboxScript` vs. `inspectSandbox`):
"[`inspect`] runs a fixed set of platform binaries; this runs student
code, which is a different thing to reason about and therefore a
different thing to grant." Running `terraform test` is running the
student's own test file and, transitively, anything a provisioner inside
it does — it belongs in the "student code" category, not the "fixed
platform binary" category, and neither existing capability fits it
cleanly: `inspectSandbox` because it mutates, `runSandboxScript` because
it is not "one script the student wrote" but an interpreted HCL document
with its own execution semantics.

**Conclusion: implementing trusted `terraform test` execution would
require a genuinely new security review** — deciding whether "the
verifier triggers a bounded Terraform operation inside the student's own
already-isolated sandbox" is an acceptable new capability, and if so, how
to bound what that operation can do (deny `local-exec`? cap wall-clock
time tighter than any lab needs? something else?). That decision was
explicitly out of scope for this task ("Do not weaken sandbox
restrictions" / "do not execute student code in the verifier service").

## 4. Classification

**TF-024 is classified PARTIALLY AUTOMATICALLY GRADED**, per the task's
own explicit instruction: "If trusted execution requires a larger
architecture change, classify TF-024 as partially graded." The
`test-results.json` checks remain in the lab (removing them would not
make the lab more honest, since the structural checks beside them already
carry the real grading weight), but TF-EXPANSION-005's "resolved" framing
is retracted — see the correction notice at the top of
`21-core-curriculum-completion.md` and the corrected header comment in
`labs/terraform/tf-024-terraform-test/lab.yaml`.

## 5. The same pattern exists elsewhere — named, not hidden

This is not unique to TF-024. `26-core-quality-audit.md`'s inventory
lists 9 labs as "partially automatically graded" for the identical
reason: at least one check reads a free-form exported transcript
(`plan.json`, a `*.log` file) or write-up (`*.md`) that a student could, in
principle, fabricate by hand without running the real command. This
includes labs that predate this task entirely — TF-011 ("Reading and
Saving an Execution Plan") is *built around* the `plan.json` pattern, and
TF-022/TF-034 use the identical "saved migration plan as evidence"
approach this track has used since early in this curriculum.

This review does not recommend ripping out every exported-artifact check
across the track. The practical difficulty of fabricating a *consistent*
fake — one whose state-based cross-checks (resource addresses, applied
content, output values) also happen to agree with a plausible but entirely
invented transcript — is real, even if not architecturally guaranteed.
What this review recommends is naming the risk precisely wherever it
exists, which `26-core-quality-audit.md`'s inventory now does, rather than
describing any one of these checks as "proof of genuine execution" without
qualification.

## 6. What would close this gap properly, if ever prioritized

1. A dedicated security review of a bounded, verifier-triggered Terraform
   operation — likely scoped to `terraform validate` and `terraform plan`
   only (genuinely read-only with respect to real infrastructure, even
   though `plan` can run data-source reads), explicitly excluding
   `terraform test`'s `command = apply` runs and any provisioner
   execution.
2. Alternatively, a sandboxed `terraform test` runner with
   provisioners disabled at the provider-schema level (not currently
   possible — Terraform has no CLI flag for this) — would need a custom
   wrapper or a provider-level denial, a larger change than this review's
   scope.
3. Short of either, this track's existing posture — genuine structural
   grading of what the student wrote, honest about not verifying that a
   specific run happened — remains the correct, defensible choice over
   either weakening the sandbox or overclaiming what a file check proves.
