# 38 — Interview Questions: Production Incident Labs (TF-036–TF-045)

100 original interview questions, 10 per lab, for instructor use alongside
TF-036 through TF-045. Each question carries: the interview question
itself, a professional answer, a simple-English explanation, the technical
reasoning behind the answer, a follow-up question, common mistakes
candidates make, and senior-level considerations an interviewer should
listen for. This content lives in the Terraform expansion docs as
instructor support material; it does not modify or duplicate Codex's
certification question bank.

---

## TF-036 — Stuck Terraform Apply

### 1. How do you tell a Terraform apply that is "stuck" apart from one that is merely slow?

- **Professional answer:** Compare its elapsed time against a known
  baseline for the operation and check whether it is making any observable
  progress (resource logs, provider activity, process state) versus
  showing no change at all over an extended window.
- **Simple English:** Slow things are still moving, even if you can't see
  it clearly. Stuck things have completely stopped, forever, unless you
  intervene.
- **Technical reasoning:** A "slow" provisioner or API call is bounded —
  it will complete given enough time. A genuinely stuck one has no
  termination condition at all; no amount of waiting changes that.
- **Follow-up:** How would you confirm this without access to the
  provider's internal logs?
- **Common mistakes:** Assuming any apply running longer than expected is
  broken and killing it, destroying in-progress work that would have
  finished.
- **Senior-level considerations:** A senior engineer distinguishes "this
  specific operation has no way to finish" from "this is within normal
  variance for this provider," and only treats the first as an incident.

### 2. What is the risk of killing a `terraform apply` mid-run?

- **Professional answer:** State may be left inconsistent with real
  infrastructure — some resources may be created or modified while others
  are not, and the lock (if any) may be left held.
- **Simple English:** Stopping it halfway can leave Terraform's records
  out of sync with what's actually out there.
- **Technical reasoning:** Terraform applies changes resource by resource
  and writes state incrementally; an interrupted apply can leave state
  reflecting a partial, real but unintended, infrastructure configuration.
- **Follow-up:** What would you check immediately after an interrupted
  apply, before running anything else?
- **Common mistakes:** Immediately re-running `apply` without first
  running `plan` to see what state Terraform thinks it's in.
- **Senior-level considerations:** Knowing that `terraform force-unlock`
  exists but is a deliberate, risky escape hatch — not a routine command.

### 3. What tools would you use to bound a provisioner that might hang, without changing Terraform itself?

- **Professional answer:** Wrap the provisioner's command in an
  OS-level bound like the `timeout` utility, so the operation is forcibly
  terminated after a fixed window regardless of what it's doing.
- **Simple English:** Put a clock on it from the outside, since you can't
  always trust the thing itself to stop.
- **Technical reasoning:** Terraform's own provisioner mechanism has no
  general timeout; bounding execution has to happen at the process level
  the provisioner runs in.
- **Follow-up:** What happens to Terraform's own state if the wrapped
  process is killed by the timeout?
- **Common mistakes:** Assuming `timeout` is available on every platform
  (it is a GNU coreutils tool, not a macOS default).
- **Senior-level considerations:** Recognizing that a forcibly-timed-out
  provisioner leaves the *resource* in an undefined state from
  Terraform's point of view — bounding it is damage control, not a fix.

### 4. Why does official guidance discourage `local-exec`/`remote-exec` provisioners generally?

- **Professional answer:** Provisioners are a last resort because
  Terraform has no visibility into or control over what they actually do,
  and they often have no idempotency or rollback semantics.
- **Simple English:** Terraform can't see inside the script it's running,
  so if that script hangs or half-finishes, Terraform is stuck too.
- **Technical reasoning:** Unlike a resource managed by a provider's own
  schema, a provisioner's success/failure is opaque to Terraform's state
  model.
- **Follow-up:** What would you reach for instead of a provisioner in most
  cases?
- **Common mistakes:** Using a provisioner for configuration management
  that a dedicated tool (cloud-init, Ansible) would do more reliably.
- **Senior-level considerations:** Knowing provisioners are sometimes
  genuinely the only option, and being able to say why in a specific case.

### 5. How would you investigate a stuck apply you cannot directly attach a debugger to?

- **Professional answer:** Check process state on the machine running
  Terraform, any logs the provisioner or provider writes, and whether the
  underlying API it's calling shows the operation as in-progress.
- **Simple English:** Look everywhere the stuck thing could be leaving a
  trail, even if Terraform itself isn't telling you anything.
- **Technical reasoning:** `TF_LOG` can increase Terraform's own verbosity,
  but a hung external process needs OS-level or API-level investigation.
- **Follow-up:** What would `TF_LOG=trace` actually show you in this case,
  and what would it not show?
- **Common mistakes:** Only looking at Terraform's own output and
  concluding "nothing's happening" when the hang is entirely inside an
  external process Terraform is just waiting on.
- **Senior-level considerations:** Knowing which layer the investigation
  needs to move to, rather than staring at the same log forever.

### 6. What's the difference between a stuck apply and a stuck state lock?

- **Professional answer:** A stuck apply is an operation that itself never
  finishes; a stuck lock is a *previous* operation's lock that was never
  released, blocking a *new* operation from starting at all.
- **Simple English:** One is "this is still running and won't stop." The
  other is "something already finished badly and left the door locked."
- **Technical reasoning:** State locking (TF-028) and a hanging
  provisioner are independent mechanisms — a lock can be stuck with no
  apply currently running, and an apply can hang with the lock correctly
  held.
- **Follow-up:** Which one does `terraform force-unlock` actually solve?
- **Common mistakes:** Reaching for `force-unlock` when the real problem
  is an apply that's still genuinely in progress.
- **Senior-level considerations:** Correctly diagnosing which failure mode
  is present before picking a remedy — the two look similar from the
  outside (a stuck terminal) but need opposite responses.

### 7. How would you prevent a recurrence of a stuck apply in CI?

- **Professional answer:** Set an explicit CI job timeout independent of
  any in-Terraform bound, so a hang fails the pipeline instead of
  consuming the runner indefinitely.
- **Simple English:** Give the whole CI job a deadline, not just the
  individual command.
- **Technical reasoning:** A CI-level timeout is a backstop that doesn't
  depend on the provisioner or provider behaving — it protects the
  pipeline even if the internal bound is missing or wrong.
- **Follow-up:** Where would you set this timeout, and what would you want
  it to do on expiry (fail vs. alert vs. retry)?
- **Common mistakes:** Only bounding the Terraform command itself and
  forgetting the CI job's own timeout can still be unbounded.
- **Senior-level considerations:** Thinking in layers of defense rather
  than one single fix.

### 8. What evidence would convince you an apply is stuck rather than just unusual for this provider?

- **Professional answer:** A documented or previously-observed typical
  duration for the same operation, combined with a long window of zero
  observable progress on this run.
- **Simple English:** Compare this run against how long it normally takes.
- **Technical reasoning:** Without a baseline, "it's taking a while" is
  not evidence of anything — some providers are legitimately slow for
  specific resource types.
- **Follow-up:** How would you establish that baseline if none exists yet?
- **Common mistakes:** Treating a first-time-seen duration as automatically
  anomalous.
- **Senior-level considerations:** Building the baseline into monitoring
  rather than relying on tribal knowledge of "it usually takes about this
  long."

### 9. Why might a provisioner that worked fine in testing hang in production?

- **Professional answer:** Production-scale resources, network conditions,
  or dependencies that don't exist in a small test environment can turn a
  normally-fast operation into one that never returns.
- **Simple English:** Testing didn't hit the thing that's actually slowing
  it down for real.
- **Technical reasoning:** A provisioner script that waits on a condition
  (a service becoming healthy, a port opening) has an implicit dependency
  on that condition actually resolving — which test environments may
  satisfy trivially and production may not.
- **Follow-up:** What would you add to the provisioner to make a hang like
  this visible sooner?
- **Common mistakes:** Assuming "it worked in staging" rules out this
  class of bug.
- **Senior-level considerations:** Designing provisioners (or avoiding
  them) with the production failure mode in mind from the start, not
  discovering it live.

### 10. What would you tell a team lead who wants to just increase every timeout to "fix" recurring stuck applies?

- **Professional answer:** A longer timeout hides the symptom longer
  without addressing why the operation hangs; the investigation into root
  cause still has to happen, and a longer timeout just delays detection.
- **Simple English:** Giving it more time to fail doesn't stop it from
  failing — it just makes you wait longer to find out.
- **Technical reasoning:** Timeouts are a safety bound, not a correctness
  mechanism; widening one changes how long you wait for a failure to
  surface, not whether the underlying cause still exists.
- **Follow-up:** What would you propose instead?
- **Common mistakes:** Treating "it stopped happening" (because the
  timeout now outlasts normal CI runs) as "it's fixed."
- **Senior-level considerations:** Pushing back on a plausible-sounding
  but wrong fix, and proposing an investigation path instead.

---

## TF-037 — Provider Upgrade Breaks Plan

### 1. What's the difference between a version constraint failing and a provider schema failing?

- **Professional answer:** A version constraint failure happens at `init`
  time, before any provider code runs — Terraform can't find a release
  satisfying the constraint. A schema failure happens later, when the
  (successfully installed) provider's actual resource arguments don't
  match what your configuration expects.
- **Simple English:** One is "I can't even get the right version." The
  other is "I got a version, but it doesn't understand what I'm asking."
- **Technical reasoning:** `required_providers` constraints are resolved
  against available releases during `init`; schema mismatches surface
  during `plan`/`validate` against the specific installed version's
  schema.
- **Follow-up:** Which one would `terraform init` alone ever catch?
- **Common mistakes:** Assuming any provider-related error after an
  upgrade is a breaking schema change, when it's often just a constraint
  that excludes the new version.
- **Senior-level considerations:** Reading the exact error text before
  assuming which category a failure falls into — the fix is completely
  different for each.

### 2. Why use `~>` instead of pinning an exact version?

- **Professional answer:** `~>` allows patch (or minor, depending on how
  many version segments are given) upgrades automatically while blocking
  breaking major/minor changes, balancing staying current against
  stability.
- **Simple English:** It lets small, safe updates through but blocks big
  ones that might break things.
- **Technical reasoning:** `~> 3.6.0` allows `>= 3.6.0, < 3.7.0`; `~> 3.6`
  allows `>= 3.6.0, < 4.0.0` — the trailing segment count changes what
  "the next breaking boundary" means.
- **Follow-up:** What would change if this constraint were `~> 3.6`
  instead of `~> 3.6.0`?
- **Common mistakes:** Not realizing the number of version segments in the
  constraint itself changes its behavior.
- **Senior-level considerations:** Choosing constraint granularity
  deliberately per provider, based on how much that provider's team is
  trusted to follow semantic versioning strictly.

### 3. What does "no available releases match the given constraints" actually tell you?

- **Professional answer:** Terraform successfully understood the
  constraint and looked for a satisfying release, and found none in
  whatever source it's installing from (registry or, here, an offline
  mirror).
- **Simple English:** It's not confused about what you asked for — it just
  doesn't have anything that fits.
- **Technical reasoning:** This is distinct from a syntax error in the
  constraint itself, which would fail differently (and earlier).
- **Follow-up:** How would this message differ in an offline mirror versus
  a real registry?
- **Common mistakes:** Assuming the provider itself is broken, rather than
  that the specific version requested isn't available where Terraform is
  looking.
- **Senior-level considerations:** Knowing to check *where* Terraform is
  resolving providers from (registry URL, mirror config) as a first step,
  not just the version number.

### 4. How would you discover what changed between two provider versions before upgrading?

- **Professional answer:** Read the provider's changelog/release notes for
  every version between current and target, specifically looking for
  marked breaking changes.
- **Simple English:** Read what the provider's maintainers say changed,
  not just jump to the newest version and see what breaks.
- **Technical reasoning:** Semantic versioning signals breaking changes via
  major version bumps, but the specifics of *what* broke are only in the
  changelog, not the version number itself.
- **Follow-up:** What would you do if the changelog doesn't mention
  anything relevant but your plan still breaks?
- **Common mistakes:** Upgrading directly from an old major version to the
  newest, skipping the intermediate versions' changelogs.
- **Senior-level considerations:** Upgrading one major version at a time in
  a non-trivial dependency graph, rather than jumping straight to latest.

### 5. What's a safe process for testing a provider upgrade before it reaches production?

- **Professional answer:** Upgrade the constraint in an isolated
  environment first, run `plan` (never `apply` without review) against a
  real or representative state, and diff the plan carefully for
  unexpected changes before promoting the constraint change anywhere else.
- **Simple English:** Try it somewhere safe first, and read closely what
  it says it would do before letting it actually do anything.
- **Technical reasoning:** `terraform plan` surfaces drift and intended
  changes without applying them, which is the right tool for evaluating an
  upgrade's blast radius.
- **Follow-up:** What would you look for specifically in that plan output?
- **Common mistakes:** Upgrading the constraint directly in the shared
  module used by every environment, with no staged rollout.
- **Senior-level considerations:** Treating a provider upgrade with the
  same rigor as an application dependency upgrade, including a rollback
  plan.

### 6. Why might `terraform init -upgrade` behave differently from a normal `init`?

- **Professional answer:** `-upgrade` tells Terraform to look for newer
  versions satisfying the existing constraints, rather than just using
  what's already locked — it can change the lock file even without any
  configuration change.
- **Simple English:** It actively goes looking for something newer, instead
  of just reusing what you already had.
- **Technical reasoning:** Without `-upgrade`, `init` respects the existing
  lock file's pinned versions when they still satisfy the constraint.
- **Follow-up:** What risk does this introduce in an automated pipeline
  that runs `init -upgrade` on every run?
- **Common mistakes:** Running `-upgrade` routinely in CI, causing
  unreviewed version drift between runs.
- **Senior-level considerations:** Treating lock-file changes from
  `-upgrade` as a reviewable diff, not a background detail.

### 7. What's the risk of loosening a version constraint just to make an error go away?

- **Professional answer:** A constraint wide enough to always resolve will
  also silently accept a future breaking release, deferring the exact
  failure you're trying to avoid to a less predictable later point.
- **Simple English:** You're not fixing the problem — you're just making
  it someone else's surprise later.
- **Technical reasoning:** Constraints exist specifically to prevent
  automatically picking up a version the configuration wasn't tested
  against.
- **Follow-up:** What constraint would you write instead, and why?
- **Common mistakes:** Replacing `~> 4.0` with no constraint at all, or
  `>= 0.0.0`, to "just make it work."
- **Senior-level considerations:** Recognizing that the correct fix widens
  the constraint only as far as the actually-tested, actually-available
  version requires — not further.

### 8. How do offline/mirrored provider installations change how you'd debug this?

- **Professional answer:** You can't assume the newest upstream release is
  reachable — the mirror only has what was deliberately baked into it, so
  "no match" might mean "not mirrored" rather than "doesn't exist."
- **Simple English:** Just because the real internet has a newer version
  doesn't mean your offline copy does.
- **Technical reasoning:** A filesystem mirror with `direct { exclude =
  ... }` fails closed for anything not explicitly mirrored, rather than
  falling back to a live fetch.
- **Follow-up:** How would you add a new provider version to such a
  mirror?
- **Common mistakes:** Troubleshooting as if the registry is reachable when
  it deliberately isn't.
- **Senior-level considerations:** Knowing the mirror's own build process
  (and who owns it) before assuming any specific version is or isn't
  available.

### 9. What's the difference between fixing the constraint and fixing the configuration to work with the new provider?

- **Professional answer:** Fixing the constraint resolves a version
  *selection* problem; fixing the configuration resolves an *incompatible
  usage* problem once the right version is actually installed. They're
  independent and a given incident might need either, both, or neither.
- **Simple English:** One is "pick the right version." The other is
  "change your code because the new version works differently."
- **Technical reasoning:** TF-037's own incident is purely a selection
  problem (the constraint excludes the only available version) — no
  configuration change is needed once the constraint matches.
- **Follow-up:** How would you tell which kind of fix an incident needs
  from its error message alone?
- **Common mistakes:** Rewriting configuration to "fix" what was actually
  just a constraint typo.
- **Senior-level considerations:** Diagnosing precisely before touching
  anything, so the fix matches the actual failure mode.

### 10. How would you communicate a provider-upgrade incident like this to a non-Terraform teammate?

- **Professional answer:** Explain it in terms of "we asked for a version
  of a dependency that isn't available where we install from" rather than
  Terraform-specific jargon, and state what's safe to assume still works
  (nothing was actually applied).
- **Simple English:** Say plainly: nothing broke in production, we just
  asked for a piece we don't have, and here's the fix.
- **Technical reasoning:** `init` failures happen before any `apply` —
  it's important to be precise that no infrastructure was touched.
- **Follow-up:** What would you say differently if this had been caught
  after a partial `apply` instead of at `init`?
- **Common mistakes:** Letting incident communication imply something was
  "broken in production" when the failure never got past `init`.
- **Senior-level considerations:** Calibrating the communicated severity to
  the actual blast radius, not the alarming-sounding error text.

---

## TF-038 — for_each Key Migration Failure

### 1. Why does changing a list's order or length matter for `for_each` but not always for `count`?

- **Professional answer:** It matters for *both* when keyed by position —
  `count` is always positionally indexed, and an index-keyed `for_each`
  behaves the same way; the risk is specific to keying by position, not
  specific to `for_each` as a feature.
- **Simple English:** If Terraform is tracking things by "slot number"
  instead of by name, removing something from the middle shifts every
  slot after it.
- **Technical reasoning:** `count.index` and `[for idx, v in list :
  tostring(idx)]` both produce position-derived keys; removing an element
  changes every subsequent element's key even though the element itself
  didn't change.
- **Follow-up:** What would make this safe regardless of list edits?
- **Common mistakes:** Believing `for_each` is inherently safer than
  `count` for every migration, when an index-keyed `for_each` has
  identical exposure.
- **Senior-level considerations:** Judging safety by the *key derivation*,
  not by which meta-argument is used.

### 2. What does a `moved` block actually do, mechanically?

- **Professional answer:** It tells Terraform that a resource instance
  previously tracked under one address is now the same object under a new
  address, so Terraform updates state in place instead of planning a
  destroy-then-create.
- **Simple English:** It says "this isn't a new thing — it's the same
  thing, just renamed."
- **Technical reasoning:** Without it, Terraform has no way to know two
  differently-addressed resource configurations refer to the same real
  object; `moved` supplies that mapping explicitly.
- **Follow-up:** What happens if you write a `moved` block pointing at an
  address that was never actually instantiated?
- **Common mistakes:** Assuming `moved` blocks need to stay in the
  configuration forever (they can be removed once every environment has
  applied past them).
- **Senior-level considerations:** Knowing `moved` blocks are a one-time
  migration aid, not a permanent structural feature.

### 3. How would you detect, before applying, that a `for_each` change is about to destroy resources it shouldn't?

- **Professional answer:** Run `terraform plan` and read the action
  symbols carefully — specifically distinguishing `-/+` (destroy and
  recreate) from `~` (update in place) on resources you expect to be
  untouched.
- **Simple English:** Look at the plan before you run it, and check which
  things it says it will tear down.
- **Technical reasoning:** The plan output explicitly marks replacement
  separately from in-place update; a plan showing replacement for an
  unrelated resource is the signal.
- **Follow-up:** What in the plan output specifically would tip you off
  that the *key*, not the resource's own arguments, caused this?
- **Common mistakes:** Skimming plan output for the total resource count
  rather than reading each individual action.
- **Senior-level considerations:** Treating an unexpected `-/+` on an
  unchanged-looking resource as a stop-and-investigate signal by default.

### 4. Why is a stable, name-based key generally preferred over an index for `for_each`?

- **Professional answer:** A name-based key ties the resource's identity
  to something meaningful and stable about the actual data, so edits
  elsewhere in the collection don't shift what any given key refers to.
- **Simple English:** Naming things by what they are, not by where they
  happen to sit in a list, means moving other things around doesn't
  confuse which one is which.
- **Technical reasoning:** `for_each` over a `toset(list_of_names)`
  derives each instance's key directly from its own value, independent of
  every other element's position.
- **Follow-up:** When might an index-based key actually be the right
  choice?
- **Common mistakes:** Treating index-keying as always wrong, when a
  genuinely fixed-size, order-irrelevant set can tolerate it.
- **Senior-level considerations:** Choosing the keying strategy based on
  whether the collection's membership is expected to change over the
  resource's lifetime.

### 5. What's the real-world cost of an unwanted destroy/recreate on a resource like this?

- **Professional answer:** Downtime or data loss for whatever that
  resource represents, even though no configuration value the team cares
  about actually changed.
- **Simple English:** Something gets torn down and rebuilt for no real
  reason, and that's not free.
- **Technical reasoning:** Destroy-then-create is Terraform's default
  remediation when it cannot update a resource in place or cannot tell two
  addresses represent the same object; it has real infrastructure
  consequences regardless of the root cause being "just" a key issue.
- **Follow-up:** What would make this specific resource type
  (`local_file`, in the lab) a low-stakes example versus something like a
  database?
- **Common mistakes:** Treating this as a cosmetic Terraform quirk rather
  than a real infrastructure risk.
- **Senior-level considerations:** Extrapolating the lab's low-stakes
  `local_file` example to what the same mistake would cost against a real
  stateful resource.

### 6. How would you review a teammate's `for_each` migration PR to catch this before it merges?

- **Professional answer:** Check whether the `for_each` key expression
  derives from a stable identifying field or from position, and request a
  `plan` output attached to the PR showing no unexpected replacements.
- **Simple English:** Ask "what happens if we remove or reorder one of
  these?" before approving, and actually look at the plan.
- **Technical reasoning:** The failure mode is invisible in the
  configuration's current state — it only shows up on the *next* edit to
  the underlying collection, so review has to anticipate that edit, not
  just read the current diff.
- **Follow-up:** What would you ask for in the PR description to make this
  reviewable?
- **Common mistakes:** Approving based on the current plan looking clean,
  without considering what a future list edit would do.
- **Senior-level considerations:** Reviewing for a failure mode that
  hasn't happened yet, not just the diff in front of you.

### 7. What would you do if you discovered the destructive replacement had already been applied in production?

- **Professional answer:** Assess what the destroyed resource held or
  provided, whether it's recoverable (from backup, from the new resource's
  own re-creation, or not at all), and only then plan remediation —
  rushing a "fix" before understanding the damage risks compounding it.
- **Simple English:** Figure out what was actually lost before doing
  anything else.
- **Technical reasoning:** Post-hoc, the state now correctly reflects the
  new (recreated) resource — there's no Terraform-level undo; recovery
  depends entirely on what that specific resource type preserves or
  doesn't across a destroy/recreate.
- **Follow-up:** How would this answer change for a stateless resource
  versus one holding data?
- **Common mistakes:** Immediately trying to "revert" the Terraform change
  as if that would restore the original resource.
- **Senior-level considerations:** Recognizing that Terraform state
  reflects reality after the fact — it can't retroactively undo a real
  destroy.

### 8. Why can't you just rename the key back to the old index value to "undo" the migration?

- **Professional answer:** The data is what's identified by name now; going
  back to index keys reintroduces exactly the same positional fragility
  you were trying to escape, and doesn't restore whatever was already
  destroyed.
- **Simple English:** That just puts you back in the same trap, and it
  doesn't bring back what's already gone.
- **Technical reasoning:** Keying strategy is a property of the
  configuration, not a recoverable piece of state — reverting it doesn't
  retroactively change what already happened to the real resources.
- **Follow-up:** What's the actual remediation path once the damage is
  done?
- **Common mistakes:** Treating "revert the config" as equivalent to
  "undo the apply."
- **Senior-level considerations:** Separating "fix the configuration going
  forward" from "remediate what already happened" as two different tasks.

### 9. What's the relationship between this failure mode and `terraform state mv`?

- **Professional answer:** `state mv` achieves the same underlying goal as
  a `moved` block — telling Terraform two addresses are the same object —
  but imperatively, by hand, against one state at a time, rather than
  declaratively in configuration that every environment applies the same
  way.
- **Simple English:** They do the same job; one you type as a one-off
  command, the other you write once and it applies everywhere
  automatically.
- **Technical reasoning:** `moved` blocks are preferred for anything
  applied across multiple environments/workspaces, since `state mv` has to
  be re-run by hand against each one.
- **Follow-up:** When would you reach for `state mv` instead of a `moved`
  block?
- **Common mistakes:** Running `state mv` against production without
  recording the same move in configuration, leaving other environments to
  hit the same destructive plan later.
- **Senior-level considerations:** Preferring the declarative, repeatable
  fix over the imperative one-off whenever more than one environment is
  involved.

### 10. How would you explain this incident's root cause to someone who has never used `for_each`?

- **Professional answer:** Explain that Terraform needs a way to tell
  "the same thing as before" apart from "something new," and if that
  "name tag" is based on position in a list rather than the thing's own
  identity, removing something from the list makes everything after it
  look like a different thing.
- **Simple English:** Imagine numbering people in a line by position —
  if someone near the front leaves, everyone behind them gets a new
  number, even though they're still the same people.
- **Technical reasoning:** This framing captures the actual mechanism
  (position-derived identity) without requiring prior Terraform
  vocabulary.
- **Follow-up:** How would you extend the analogy to explain the fix
  (`moved` blocks)?
- **Common mistakes:** Over-explaining Terraform-specific syntax to an
  audience that needs the concept, not the HCL.
- **Senior-level considerations:** Being able to compress a real incident
  into an accurate, jargon-free explanation for a mixed-technical
  audience — a genuinely different skill from diagnosing it.

---

## TF-039 — Duplicate Resource Address

### 1. Why does Terraform reject two resource blocks with the same address instead of merging them?

- **Professional answer:** A resource address is meant to uniquely
  identify one real object in state; allowing two configuration blocks to
  both claim that address would make it ambiguous which one's arguments
  actually apply.
- **Simple English:** Two different instructions can't both own the same
  name — Terraform doesn't know which one you really meant.
- **Technical reasoning:** State maps one address to one set of applied
  attributes; there is no defined merge semantics for two independently
  authored configuration blocks at the same address.
- **Follow-up:** What would you expect if the two blocks happened to have
  identical arguments?
- **Common mistakes:** Assuming Terraform would just use "the last one" or
  somehow combine them — it rejects the configuration outright instead.
- **Senior-level considerations:** Knowing this fails at `validate` time,
  before any plan or apply, which should shape how urgently it needs to be
  fixed (nothing has touched real infrastructure yet).

### 2. How does this happen in a real team, given that it seems like an obvious mistake?

- **Professional answer:** Usually from two people or two previously
  separate modules/files both adding what they believed was a new resource
  with the same natural name, without either noticing the other's file.
- **Simple English:** Two people reach for the same obvious name at the
  same time, in different files, without seeing each other's work.
- **Technical reasoning:** Terraform resolves all `.tf` files in a
  directory together — there's no per-file namespacing, so two files
  genuinely do collide if they pick the same type+name.
- **Follow-up:** What review practice would catch this before merge?
- **Common mistakes:** Assuming file boundaries provide any isolation
  within the same working directory.
- **Senior-level considerations:** Recommending module boundaries (which
  *do* provide namespacing) for genuinely independent pieces of
  infrastructure, rather than flat files in one directory.

### 3. What's the right way to resolve a duplicate address when both blocks have real, needed content?

- **Professional answer:** Merge the arguments into a single block that
  preserves everything both originally intended, rather than deleting
  either side's work.
- **Simple English:** Combine what both people wrote into one correct
  version — don't just throw one half away.
- **Technical reasoning:** Each duplicate declaration typically represents
  a real requirement from whoever wrote it; the fix needs to satisfy both,
  not pick a winner.
- **Follow-up:** What would you do if the two blocks set the *same*
  argument to conflicting values?
- **Common mistakes:** Deleting whichever block is "in the way" without
  checking what its arguments were actually for.
- **Senior-level considerations:** Treating a merge conflict like this as
  a design conversation with whoever wrote the other half, not a unilateral
  deletion.

### 4. What's the difference between this and a real import conflict (two Terraform configs managing the same real resource)?

- **Professional answer:** A duplicate address is a configuration-only
  problem resolved at `validate`/`plan` time with no real infrastructure
  involved yet; two configurations managing the same *real* resource is a
  state-level conflict that can cause one apply to undo another's changes
  against actual infrastructure.
- **Simple English:** One is a typo-level mistake caught before anything
  happens. The other is two separate systems fighting over the same real
  thing.
- **Technical reasoning:** The first never reaches a provider API call;
  the second can produce genuinely conflicting applies against the same
  real object from two different state files.
- **Follow-up:** How would you detect the second kind, which `validate`
  can't catch?
- **Common mistakes:** Conflating "duplicate in one config" with
  "duplicate management across configs" as the same category of problem.
- **Senior-level considerations:** Recognizing that only one of these two
  failure modes is actually dangerous to real infrastructure, and
  prioritizing accordingly.

### 5. How would `terraform validate` help you here versus `terraform plan`?

- **Professional answer:** `validate` checks configuration syntax and
  internal consistency without needing any provider credentials or state
  access, and catches a duplicate address immediately — it doesn't need to
  get as far as `plan` does.
- **Simple English:** `validate` is the quick, cheap check that catches
  this kind of mistake before you even try to plan anything.
- **Technical reasoning:** Duplicate resource declarations are a
  configuration-parsing-level error, resolved before Terraform ever builds
  a dependency graph against real provider schemas.
- **Follow-up:** What kinds of errors would `validate` miss that `plan`
  would catch?
- **Common mistakes:** Jumping straight to `plan` (or `apply`) when a
  faster, more targeted check would have caught the same issue sooner.
- **Senior-level considerations:** Using `validate` as a fast first gate in
  CI, before the slower `plan` step.

### 6. What would you look for across a multi-file project to prevent this proactively?

- **Professional answer:** Consistent, enforced naming conventions per
  file or module, and a CI step that runs `terraform validate` on every
  change before merge.
- **Simple English:** Agree on how things get named ahead of time, and let
  automation catch it if someone breaks the agreement.
- **Technical reasoning:** `validate` running in CI catches this
  deterministically on every PR, rather than relying on individual
  reviewers noticing a name collision across files they may not both be
  reviewing closely.
- **Follow-up:** Would module boundaries have prevented this in this
  specific lab's layout?
- **Common mistakes:** Relying purely on human review to catch
  cross-file naming collisions in a large codebase.
- **Senior-level considerations:** Designing the review/CI process so this
  class of mistake is caught by a machine, not by vigilance.

### 7. Why might merging two files' worth of resource configuration into one block be the wrong fix in some cases?

- **Professional answer:** If the two original declarations actually
  represented two genuinely different resources that happened to collide
  on name by coincidence, merging them would incorrectly combine two
  distinct things into one.
- **Simple English:** Sometimes the two things that collided were never
  supposed to be the same thing at all — in that case, rename one instead
  of merging.
- **Technical reasoning:** The correct fix depends on *intent*: same
  object, split across files by accident (merge) versus two different
  objects, accidentally same name (rename one).
- **Follow-up:** How would you tell which case you're in?
- **Common mistakes:** Defaulting to "merge" without first confirming both
  declarations were actually meant to describe the same resource.
- **Senior-level considerations:** Asking the "same thing or different
  thing" question explicitly before touching either declaration.

### 8. What does `jsonencode()`'s key ordering behavior have to do with this incident?

- **Professional answer:** `jsonencode()` always emits object keys in
  alphabetical order regardless of the order they're written in HCL, which
  matters if a grading or comparison check expects an exact string rather
  than a semantically-equal JSON structure.
- **Simple English:** No matter what order you type the fields in, the
  output always comes out in the same alphabetical order.
- **Technical reasoning:** This is specific, confirmed Terraform behavior,
  not an assumption — relevant whenever a lab or downstream system expects
  an exact rendered string rather than parsing the JSON structurally.
- **Follow-up:** Why might a grading check that expects exact string
  equality be fragile, and what would be more robust?
- **Common mistakes:** Writing fields in the "logical" order and being
  surprised the rendered output doesn't match that order.
- **Senior-level considerations:** Preferring structural JSON comparison
  over exact-string comparison wherever the consuming system allows it.

### 9. How would you explain to a junior engineer why "just delete the other one" is the wrong instinct here?

- **Professional answer:** Deleting a block without understanding what it
  was for risks silently losing a real requirement someone else added —
  the error is annoying, but the information in both blocks is real and
  needs to be preserved, not discarded for convenience.
- **Simple English:** The error is just Terraform telling you "pick one" —
  it's not telling you which one is wrong, and often neither one is wrong
  on its own.
- **Technical reasoning:** The duplicate-address error carries no semantic
  judgment about which block is "correct" — it is purely a structural
  constraint.
- **Follow-up:** What would you ask the junior engineer to check before
  deleting anything?
- **Common mistakes:** Treating the error message's target (whichever
  block Terraform happens to report second) as the "wrong" one.
- **Senior-level considerations:** Teaching the habit of understanding
  intent before resolving a structural conflict, not just making the
  error go away.

### 10. What would a good commit message look like for this fix, and why does that matter?

- **Professional answer:** It should explain that two independently-added
  declarations were merged and name what each contributed, so a future
  reader understands this wasn't an arbitrary simplification.
- **Simple English:** Explain what you combined and why, so nobody later
  wonders if something got lost.
- **Technical reasoning:** Git history is often the only record of *why*
  a merge happened this way, since the "before" state (two separate
  blocks) no longer exists in the file.
- **Follow-up:** What would you want to see in the PR description beyond
  the commit message?
- **Common mistakes:** A commit message like "fix duplicate resource" that
  gives no information about what was actually preserved.
- **Senior-level considerations:** Writing history for the next person who
  has to understand a merge decision, not just for passing review today.

---

## TF-040 — Terraform Dependency Cycle

### 1. What does Terraform's dependency graph actually represent?

- **Professional answer:** A directed graph where an edge from A to B
  means "B must be created/updated before A," derived from Terraform
  parsing every reference one resource's configuration makes to another.
- **Simple English:** It's a map of "this needs that to exist first,"
  built automatically from what your code refers to.
- **Technical reasoning:** Terraform builds this graph statically from
  attribute references before any apply, which is also how it detects
  cycles before ever touching real infrastructure.
- **Follow-up:** Why does Terraform need this graph instead of just
  applying resources in the order they're written?
- **Common mistakes:** Assuming resource order in the `.tf` file
  determines apply order (it does not — the graph does).
- **Senior-level considerations:** Reasoning about apply order purely in
  terms of the reference graph, never file layout.

### 2. Why is a cycle a hard error rather than something Terraform tries to resolve automatically?

- **Professional answer:** A cycle means there is no valid order to create
  the two resources at all — each one genuinely needs the other to exist
  first, which is logically impossible to satisfy, not just hard to order.
- **Simple English:** If A needs B done first, and B needs A done first,
  there's no order that actually works — that's not something you can
  schedule around.
- **Technical reasoning:** Terraform's graph execution model requires a
  valid topological order; a cycle means none exists, so execution cannot
  proceed under any ordering strategy.
- **Follow-up:** Is there any real-world infrastructure relationship that
  is genuinely, unavoidably circular like this?
- **Common mistakes:** Assuming a cycle reflects an exotic, rare
  requirement rather than almost always a design mistake.
- **Senior-level considerations:** Recognizing that a reported cycle is
  the single strongest signal to step back and reconsider the resource
  design, not to look for a clever workaround.

### 3. What's the general technique for breaking a two-resource reference cycle?

- **Professional answer:** Introduce a third value — typically a `local`
  — that both resources derive from independently, so neither resource
  needs to reference the other directly.
- **Simple English:** Give both things the same shared starting point
  instead of having them point at each other.
- **Technical reasoning:** This removes the A→B and B→A edges entirely,
  replacing them with A→local and B→local, which has no cycle.
- **Follow-up:** What if the two resources genuinely need each other's
  *computed* (not input) values, not just a shared starting point?
- **Common mistakes:** Trying to fix a cycle by reordering resource blocks
  in the file, which has no effect on the graph.
- **Senior-level considerations:** Recognizing when the shared-value
  pattern doesn't apply (true mutual computed dependency) and knowing that
  case usually needs a completely different design, sometimes a `data`
  source round-trip or a second apply.

### 4. Why does the task explicitly reject "just delete one side" as a valid fix?

- **Professional answer:** Deleting required infrastructure to make an
  error disappear doesn't fix the actual design problem and loses real
  functionality that resource was providing.
- **Simple English:** Removing one of the two things isn't fixing the
  relationship — it's just making something you needed disappear.
- **Technical reasoning:** A cycle is a symptom of a design flaw in how
  dependencies are expressed, not evidence that one of the two resources
  shouldn't exist.
- **Follow-up:** How would you tell the difference between "this resource
  shouldn't exist" and "this reference pattern is wrong"?
- **Common mistakes:** Treating the error as license to simplify away
  anything causing friction, rather than fixing the reference.
- **Senior-level considerations:** Holding the line on preserving required
  functionality even when a shortcut would make the error go away faster.

### 5. How would you investigate which specific references are forming the cycle in a larger, real configuration?

- **Professional answer:** Read the cycle error's listed resource chain
  carefully (Terraform names every resource in the cycle), then open each
  one's configuration and trace exactly which attribute reference points
  at which other resource.
- **Simple English:** Terraform actually tells you the loop's members —
  go look at each one and find the specific line that points at the next.
- **Technical reasoning:** The error message enumerates the cycle's
  members in order, which is a direct map to go check, resource by
  resource, for the offending reference.
- **Follow-up:** What tool, beyond reading the error, could visualize the
  whole dependency graph for a larger configuration?
- **Common mistakes:** Guessing at the cause instead of reading the error's
  own resource list closely.
- **Senior-level considerations:** Knowing `terraform graph` exists and
  when it's worth reaching for versus just reading the error directly.

### 6. What's the relationship between this failure and implicit versus explicit dependencies?

- **Professional answer:** This cycle is formed by implicit dependencies —
  attribute references Terraform discovers automatically — and the same
  mistake is possible (though rarer, since it's more visible) with
  explicit `depends_on` as well.
- **Simple English:** Terraform usually figures out order by watching what
  references what; the same "A needs B needs A" trap can happen either
  way it figures that out.
- **Technical reasoning:** Both implicit (attribute reference) and
  explicit (`depends_on`) edges feed the same graph and are checked for
  cycles identically.
- **Follow-up:** Would an explicit `depends_on` cycle be easier or harder
  to spot than an implicit one, and why?
- **Common mistakes:** Assuming cycles only happen with explicit
  `depends_on`, when implicit references cause them just as easily (and
  arguably more often, since they're less visually obvious).
- **Senior-level considerations:** Auditing both kinds of dependency when
  investigating or reviewing for cycle risk.

### 7. Why might a cycle only appear after a refactor, in configuration that previously worked fine?

- **Professional answer:** A refactor that adds a new reference from an
  existing resource back toward something that already (directly or
  transitively) depends on it introduces the cycle — the two resources
  individually haven't changed, but their new relationship has.
- **Simple English:** Each piece on its own still looks fine — it's the
  new connection between them that creates the loop.
- **Technical reasoning:** Cycles are a property of the whole graph, not
  any single resource, so a locally-small-looking change can create a
  graph-wide problem.
- **Follow-up:** How would you review a refactor PR specifically for this
  risk?
- **Common mistakes:** Reviewing a refactor PR's diff resource-by-resource
  without considering the overall reference graph it produces.
- **Senior-level considerations:** Thinking about dependency-graph impact
  as its own review dimension, separate from "does each resource's own
  config look correct."

### 8. What would you tell a teammate who proposes using a `data` source to "work around" the cycle instead of restructuring?

- **Professional answer:** Ask specifically what the `data` source would
  read and when — a `data` source reading something not yet created would
  just fail differently, while one reading an external, independent fact
  can genuinely break the cycle legitimately.
- **Simple English:** It might work, but only if what it's reading
  actually exists independently of the thing creating the loop — ask them
  to be specific about that.
- **Technical reasoning:** `data` sources still participate in the
  dependency graph if they reference managed resources; they only avoid
  the cycle if they read something genuinely external to it.
- **Follow-up:** Give an example of a `data` source read that would and
  wouldn't actually break this specific cycle.
- **Common mistakes:** Assuming any `data` source automatically sidesteps
  dependency-graph concerns.
- **Senior-level considerations:** Evaluating a proposed workaround against
  the actual graph it would produce, not against how it sounds.

### 9. How would you explain a dependency cycle to someone with no Terraform background, using a real-world analogy?

- **Professional answer:** Use a chicken-and-egg framing: if the chicken
  needs an egg to exist first, and the egg needs a chicken to exist
  first, nothing can ever get started — the fix isn't picking one to go
  first, it's realizing neither should depend on the other that way.
- **Simple English:** It's the classic chicken-and-egg problem, in code.
- **Technical reasoning:** This captures the core property (mutual,
  unsatisfiable precedence) without needing any Terraform-specific
  vocabulary.
- **Follow-up:** How would you extend the analogy to explain the fix
  (a shared starting point both derive from)?
- **Common mistakes:** Reaching for an overly technical analogy that still
  requires programming background to follow.
- **Senior-level considerations:** Being able to compress a graph-theory
  concept into something genuinely accessible, a skill distinct from
  understanding the concept itself.

### 10. What would a monitoring or CI check look like that catches a new cycle before it reaches production?

- **Professional answer:** Run `terraform validate` (or `plan`) in CI on
  every change — a cycle is a hard, deterministic failure that any such
  run will always catch before merge.
- **Simple English:** Just always run the check — it genuinely can't miss
  this one.
- **Technical reasoning:** Cycle detection is unconditional and
  deterministic in Terraform's graph-building step; there's no scenario
  where a real cycle silently passes `validate`.
- **Follow-up:** Given that, why do cycles still reach real codebases at
  all?
- **Common mistakes:** Assuming extra tooling beyond standard CI validation
  is needed to catch this specific class of error.
- **Senior-level considerations:** Recognizing that the gap here is almost
  always process (not running `validate` in CI at all, or not running it
  before merge), not detection capability.

---

## TF-041 — Sensitive Data Exposure

### 1. What exactly does `sensitive = true` do, and what doesn't it do?

- **Professional answer:** It suppresses the value from the Terraform
  CLI's own output (plan, apply, console) by default. It does not encrypt
  or redact the value in the state file, which always stores every value
  in plaintext regardless of this flag.
- **Simple English:** It stops the value from being printed to your
  screen. It does nothing to protect the file Terraform saves it in.
- **Technical reasoning:** CLI display suppression and state storage are
  two entirely separate mechanisms; `sensitive` only touches the first.
- **Follow-up:** What would actually protect the value sitting in state?
- **Common mistakes:** Treating `sensitive = true` as a complete fix for a
  secret-handling incident.
- **Senior-level considerations:** Being able to name, specifically, what
  layer of protection is still missing after `sensitive` is applied.

### 2. Why does `sensitive` need to be set independently on both the variable and the output?

- **Professional answer:** Each one controls redaction at a different
  point — marking the variable sensitive redacts it wherever it's used in
  plan/apply output generally; marking the output sensitive separately
  redacts it specifically at output display. Marking only one leaves the
  other's display surface unprotected.
- **Simple English:** They're two separate switches, in two separate
  places, and both need to be flipped.
- **Technical reasoning:** Confirmed directly from the verifier's
  `terraform_variable_declared` (checks `has_sensitive` on the variable)
  and `terraform_output_sensitive` (checks state's per-output `sensitive`
  flag) — these are genuinely independent, not a convenience alias for
  one setting.
- **Follow-up:** What would you observe in CLI output if only the
  variable, and not the output, were marked sensitive?
- **Common mistakes:** Assuming marking one automatically propagates to
  the other.
- **Senior-level considerations:** Auditing both independently during a
  real review, rather than checking for the word "sensitive" anywhere in
  the file and assuming full coverage.

### 3. If state always stores plaintext regardless of `sensitive`, what actually protects a secret in state?

- **Professional answer:** Access control and encryption on the state
  backend itself (who/what can read the state file or remote backend),
  and in many cases keeping real secrets out of Terraform state entirely
  by sourcing them from a dedicated secrets manager at apply time.
- **Simple English:** Lock down who can read the file Terraform saves, and
  where possible, don't put real secrets in there in the first place.
- **Technical reasoning:** `sensitive` is a display concern; state
  confidentiality is an access-control and architecture concern, solved at
  a completely different layer (backend permissions, encryption at rest,
  secret-manager integration).
- **Follow-up:** What would change about your answer for a remote backend
  versus a local one?
- **Common mistakes:** Looking for a Terraform-language-level setting that
  solves state confidentiality, when the real fix is usually architectural.
- **Senior-level considerations:** Recommending a secrets-manager
  integration as the long-term fix, not just tighter file permissions on
  the current local state.

### 4. How would you discover that a value had already leaked via CLI output, after the fact?

- **Professional answer:** Check every place that CLI output could have
  been captured and retained — CI logs, terminal session recordings,
  shared screens, pasted output in chat or tickets — and treat all of them
  as compromised if the output predates the `sensitive` fix.
- **Simple English:** Think about everywhere that output could have been
  saved or seen, and assume all of it counts.
- **Technical reasoning:** The exposure window is bounded by "since this
  configuration first printed it" to "since the fix was applied," and
  every retained copy of output from that window is a real exposure, not
  a hypothetical one.
- **Follow-up:** How would you estimate the exposure window if you don't
  know exactly when the variable was first used?
- **Common mistakes:** Only checking the most recent run's output and
  assuming that bounds the whole exposure.
- **Senior-level considerations:** Treating "we fixed the display" and
  "we know the full exposure window" as two separate, both-necessary
  pieces of incident response.

### 5. Why is rotating the real credential a separate step from fixing the Terraform configuration?

- **Professional answer:** Fixing `sensitive` stops *future* exposure; it
  does nothing about a value that has already been seen by whoever had
  access during the exposure window — only rotating the actual credential
  neutralizes what's already leaked.
- **Simple English:** The code fix stops it happening again. It doesn't
  undo what already happened.
- **Technical reasoning:** These are chronologically and causally
  independent — the configuration fix addresses the mechanism, rotation
  addresses the consequence that already occurred.
- **Follow-up:** In what order would you actually perform these two
  actions during a real incident?
- **Common mistakes:** Treating the configuration fix as sufficient
  incident closure without ever confirming rotation happened.
- **Senior-level considerations:** Not closing an incident like this until
  both the mechanism and the consequence are separately confirmed
  addressed.

### 6. What's the difference between this incident and TF-045 (state committed to git)?

- **Professional answer:** TF-041 is about an unmarked value printing in
  CLI output; TF-045 is about the (always-plaintext) state file itself
  ending up in version control. They can occur independently of each
  other — fixing one doesn't fix the other.
- **Simple English:** One is "it showed up on your screen." The other is
  "the file with it in it got permanently saved somewhere it shouldn't
  be."
- **Technical reasoning:** `sensitive` marking has zero effect on whether
  state is committed to git — that's purely a `.gitignore` and repository
  hygiene concern, unrelated to CLI redaction.
- **Follow-up:** Could both incidents happen to the same configuration at
  once? What would that look like?
- **Common mistakes:** Assuming fixing one of these two incidents also
  addresses the other.
- **Senior-level considerations:** Recognizing these as genuinely separate
  controls that both need to be in place, not variations of the same fix.

### 7. How would you write a lab or test that proves `sensitive` is actually working, rather than just present in the code?

- **Professional answer:** Check the *state's* own recorded `sensitive`
  flag on the output (which reflects what was actually applied), not just
  whether the word `sensitive` appears in the `.tf` source — a student
  could write the keyword without it taking effect, or revert it after a
  first apply.
- **Simple English:** Check what Terraform actually recorded as true,
  not just what the source code happens to say.
- **Technical reasoning:** This is exactly how
  `terraform_output_sensitive` is implemented — it reads
  `state.outputs[name].sensitive`, the authoritative post-apply record,
  not the raw `.tf` text.
- **Follow-up:** Why might checking the `.tf` source text be insufficient
  even if it currently says `sensitive = true`?
- **Common mistakes:** Grading or reviewing based on source text presence
  rather than the actual applied, recorded behavior.
- **Senior-level considerations:** Designing verification around ground
  truth (what was actually applied) rather than surface signals (what the
  source currently says).

### 8. What would you say to a developer who argues "it's just a training/fixture value, marking it sensitive doesn't matter here"?

- **Professional answer:** The habit and the mechanism are what's being
  practiced — a real incident doesn't announce itself as "this one's
  real," so the discipline of marking sensitive values correctly has to
  be unconditional, independent of whether this specific instance happens
  to be fictional.
- **Simple English:** You don't get a warning label on the day it's a real
  secret — practice the habit every time.
- **Technical reasoning:** There's no technical distinction Terraform
  could enforce between "this secret is real" and "this one isn't" — the
  marking discipline has to be applied uniformly by convention.
- **Follow-up:** How would you build an organizational habit (lint rule,
  review checklist) that enforces this uniformly?
- **Common mistakes:** Treating "sensitive-looking" variable names as a
  reliable enough signal on their own, without actually marking them.
- **Senior-level considerations:** Pushing for a structural enforcement
  (naming convention + lint rule) rather than relying on individual
  judgment calls per variable.

### 9. How would this incident look different in a CI/CD pipeline versus a developer's local terminal?

- **Professional answer:** CI logs are typically retained, often broadly
  accessible, and sometimes even externally reachable (depending on the
  CI provider's settings) for much longer than a local terminal's
  scrollback — making a CI exposure generally worse and harder to bound.
- **Simple English:** A CI log usually sticks around and is seen by more
  people than whatever scrolled past on someone's own laptop.
- **Technical reasoning:** The underlying mechanism (unmarked value
  printed by the CLI) is identical in both contexts; the blast radius and
  retention differ enormously based on where the output lands and who/what
  can read it afterward.
- **Follow-up:** What CI-specific controls would you recommend beyond the
  Terraform-level fix?
- **Common mistakes:** Assuming a "quick local test run" is a low-stakes
  place for this to happen.
- **Senior-level considerations:** Treating CI log retention and access
  policy as part of the actual blast-radius assessment, not an
  afterthought.

### 10. How would you phrase the incident note's "what sensitive does not fix" section so it actually demonstrates understanding, not just the right keyword?

- **Professional answer:** State specifically and concretely what layer
  remains unprotected (state file content, backend access, the real
  credential itself) rather than a generic disclaimer, and connect it
  back to what action is still required as a result.
- **Simple English:** Don't just say "it's not fully fixed" — say exactly
  what's still exposed and what you'd still need to do about it.
- **Technical reasoning:** This mirrors the grading-integrity point made
  throughout this document: the automatic check can verify the required
  phrase is present, but a reviewer should look for whether the reasoning
  behind it is actually specific and correct.
- **Follow-up:** What would a shallow, keyword-matching-only version of
  this section look like, versus a genuinely specific one?
- **Common mistakes:** Writing just enough to satisfy a known required
  phrase without engaging with why it's required.
- **Senior-level considerations:** This question itself models the kind
  of structural-versus-reasoning distinction a senior reviewer should
  apply to every written incident artifact in this whole lab series.

---

## TF-042 — Wrong Workspace Deployment

### 1. What is a Terraform workspace, precisely, and what isn't it?

- **Professional answer:** A workspace is a named, independent state file
  (or state path) within the same backend and configuration — it is not a
  separate configuration, separate backend, or separate set of
  credentials.
- **Simple English:** It's a separate "save file" for the same game, not a
  different game.
- **Technical reasoning:** `terraform.tfstate.d/<name>/terraform.tfstate`
  is the only thing that actually differs between workspaces using the
  local backend — everything else (provider config, resource
  definitions) is shared.
- **Follow-up:** What are the real risks of relying on workspaces for
  environment separation, given how little actually isolates them?
- **Common mistakes:** Assuming workspace selection alone provides the
  same safety as genuinely separate backends/credentials per environment.
- **Senior-level considerations:** Being able to articulate exactly why
  many teams move away from workspace-based environment separation toward
  separate state backends or even separate repositories per environment.

### 2. How did production end up holding staging's values in this incident?

- **Professional answer:** Someone ran `apply` while the wrong workspace
  was selected, or passed the wrong `-var-file`, and the mismatch between
  "which workspace is active" and "which var file is being applied" went
  unnoticed because nothing in the command itself flags that mismatch.
- **Simple English:** Someone pointed the right settings at the wrong save
  file, and nothing stopped them.
- **Technical reasoning:** `terraform workspace select` and
  `-var-file=...` are two entirely independent choices — Terraform
  enforces no relationship between them, so a human has to keep them in
  sync manually.
- **Follow-up:** What would a "wrapper" that enforces this relationship
  actually need to check?
- **Common mistakes:** Blaming "an engineer being careless" as the root
  cause, when the actual root cause is the lack of any automated check
  tying workspace to var-file.
- **Senior-level considerations:** Diagnosing the systemic gap (no
  enforced relationship) rather than the individual mistake, since the
  individual mistake will recur without a systemic fix.

### 3. How would you confirm which workspace is "active" before running a risky apply?

- **Professional answer:** `terraform workspace show`, and ideally have
  that check be automated and gate the apply rather than relying on a
  human remembering to run it.
- **Simple English:** Ask Terraform directly which save file it's
  currently pointed at — and better, have a script ask for you, every
  time.
- **Technical reasoning:** `workspace show` reflects the actual selected
  workspace state, which is the ground truth the apply will act against.
- **Follow-up:** Why is "ideally automated" more important than "the
  command exists"?
- **Common mistakes:** Relying on remembering to check manually every
  time, which is exactly the habit that failed in this incident.
- **Senior-level considerations:** Designing the check as a gate in the
  pipeline, not a step a human has to remember.

### 4. Why does the recovery for this incident need to fix production without touching staging at all?

- **Professional answer:** Staging is correct and uninvolved in the
  incident — any fix that touches it either risks breaking something that
  wasn't broken, or signals that the responder doesn't actually understand
  which workspace was affected.
- **Simple English:** Don't fix the thing that was never broken.
- **Technical reasoning:** Workspaces are independent state; a correct,
  surgical fix only re-applies against the `production` workspace's own
  state and var-file, leaving `staging`'s state file completely untouched.
- **Follow-up:** How would you verify, after your fix, that staging really
  wasn't touched?
- **Common mistakes:** Re-applying against "all workspaces" or
  re-running some broader script that touches more than the one affected
  workspace.
- **Senior-level considerations:** Treating "did I accidentally touch the
  thing I wasn't trying to fix" as an explicit verification step, not an
  assumption.

### 5. What's the difference between this incident and TF-019's multi-environment lab?

- **Professional answer:** TF-019 teaches how to correctly use
  workspaces/tfvars for multiple environments in the first place; TF-042
  assumes that knowledge and focuses on diagnosing an incident where
  selection already went wrong, plus designing a preventive control for
  next time.
- **Simple English:** One teaches you how to do it right from scratch. The
  other assumes you know how, and teaches you to notice and fix it when
  someone didn't.
- **Technical reasoning:** TF-042's prerequisite is TF-019 specifically
  because it builds directly on that foundation rather than re-teaching
  it.
- **Follow-up:** What would make a student ready for TF-042 but clearly
  not yet ready for it (i.e., what does TF-019 need to have actually
  taught them)?
- **Common mistakes:** Treating the two labs as redundant rather than
  sequential.
- **Senior-level considerations:** Recognizing the pedagogical layering —
  "how to do X correctly" before "how to recover when X went wrong" — as
  deliberate curriculum design, not an accident of lab numbering.

### 6. What preventive control would you actually propose, beyond "be more careful"?

- **Professional answer:** A wrapper around `apply` that runs
  `workspace show`, compares it against the environment name embedded in
  the `-var-file` path being passed, and refuses to proceed on a mismatch.
- **Simple English:** Make the computer check that the save file and the
  settings file agree, before it's allowed to actually apply anything.
- **Technical reasoning:** This directly closes the systemic gap
  identified in question 2 — no enforced relationship between workspace
  selection and var-file selection — by adding exactly that enforcement.
- **Follow-up:** What would this wrapper need to do differently in a CI
  pipeline versus an interactive terminal?
- **Common mistakes:** Proposing a purely process-based control ("add a
  checklist step") instead of a mechanical one that can't be skipped.
- **Senior-level considerations:** This is literally what TF-042's
  grading rejects as insufficient — a vague "review changes more
  carefully" answer fails the "specifically engages with workspace
  selection" check, which mirrors what a real reviewer should also
  reject.

### 7. Why is a mismatch like this often silent — no error, no crash — until someone notices the wrong values?

- **Professional answer:** Applying valid Terraform configuration with
  valid (if wrong) variable values against a valid (if wrong) workspace
  produces a completely successful apply from Terraform's point of view —
  nothing about the command is actually invalid.
- **Simple English:** Terraform did exactly what it was told — it just
  wasn't told the right thing.
- **Technical reasoning:** There is no validation layer that knows
  "production" *should* mean "replicas = 6" — that mapping exists only in
  human intent, not in anything Terraform checks.
- **Follow-up:** What would it take to make Terraform itself aware of that
  intended mapping?
- **Common mistakes:** Expecting Terraform to catch this kind of mistake
  on its own, when nothing in the tool's design is positioned to.
- **Senior-level considerations:** Recognizing this as a design gap in the
  *process*, which only process (or a wrapper) can close — not something
  to wait for Terraform itself to prevent.

### 8. How would you verify your fix actually worked, beyond "the apply succeeded"?

- **Professional answer:** Read the actual output values after the apply
  and compare them directly against what the correct environment's
  `tfvars` specifies — a successful apply only proves the command ran, not
  that the result matches intent.
- **Simple English:** Check the actual numbers came out right, not just
  that nothing crashed.
- **Technical reasoning:** This mirrors exactly what TF-042's own grading
  checks against — the applied state's output values, directly, rather
  than just whether an apply command returned success.
- **Follow-up:** What specific values would you check for this incident?
- **Common mistakes:** Treating "it applied without error" as equivalent
  to "it's fixed."
- **Senior-level considerations:** Building the habit of verifying
  outcome, not just execution, into every incident response — this
  generalizes well beyond this one lab.

### 9. What would you include in the incident timeline for something like this?

- **Professional answer:** When the wrong apply actually happened (not
  when it was discovered), when it was discovered, what was running
  against the wrong configuration in between, and when the corrected
  apply completed.
- **Simple English:** When it actually went wrong, when someone noticed,
  what was affected in between, and when it got fixed.
- **Technical reasoning:** The gap between "went wrong" and "discovered"
  is often the most operationally important part of the timeline — it
  bounds how long production ran with wrong values.
- **Follow-up:** How would you establish when the wrong apply actually
  happened, if nobody noticed at the time?
- **Common mistakes:** Only recording "when we noticed" as if that's when
  the incident started.
- **Senior-level considerations:** Actively reconstructing the full
  exposure/impact window rather than anchoring the whole incident
  narrative to the discovery moment.

### 10. How would you generalize this lesson to a system that doesn't use Terraform workspaces at all?

- **Professional answer:** The underlying lesson — that two independently
  selected settings (here, workspace and var-file) can silently diverge
  unless something enforces their relationship — applies to any system
  with more than one independently-chosen "which environment am I
  targeting" control (a kubeconfig context and a namespace, a database
  connection string and a feature flag, etc.).
- **Simple English:** Any time you pick "which environment" in two
  separate places, you can end up with them disagreeing — and that's the
  real lesson here, not anything specific to Terraform.
- **Technical reasoning:** This reframes the incident as an instance of a
  general class (independently-selected context identifiers silently
  diverging), which is the actual transferable skill.
- **Follow-up:** Give a concrete non-Terraform example of this same
  failure class from your own experience.
- **Common mistakes:** Treating this incident as a Terraform-specific
  quirk rather than an instance of a broader, common operational failure
  pattern.
- **Senior-level considerations:** This kind of generalization is exactly
  what separates "I fixed this specific bug" from "I understand the class
  of bug this is" — the latter is what prevents the next ten incidents,
  not just this one.

---

## TF-043 — Dependency Lock File Mismatch

### 1. What is `.terraform.lock.hcl` actually for?

- **Professional answer:** It records the exact provider versions and
  cryptographic checksums Terraform verified during a prior `init`, so
  every subsequent `init` — on any machine — installs a package that
  verifiably matches, rather than trusting whatever it happens to download
  this time.
- **Simple English:** It's a receipt proving "this exact provider package
  is the one we already checked and trust" — every future install has to
  match that receipt.
- **Technical reasoning:** This is genuinely confirmed Terraform behavior:
  `init` fails outright if a provider package's computed checksum doesn't
  match any hash recorded in the lock file.
- **Follow-up:** Why does this matter more as a team grows, versus a
  single developer working alone?
- **Common mistakes:** Treating the lock file as an incidental, safely
  ignorable artifact rather than a security-relevant integrity record.
- **Senior-level considerations:** Understanding this as supply-chain
  integrity verification, not configuration bookkeeping.

### 2. What's the difference between a checksum-mismatch error and a version-constraint error?

- **Professional answer:** A checksum mismatch means Terraform found a
  provider package satisfying the version constraint, but its contents
  don't match the hash the lock file recorded for that version — a
  mismatch error means the right-looking package was found but didn't
  verify. A constraint error means no version satisfying the requirement
  was found at all.
- **Simple English:** One says "I found what looks like the right thing,
  but it doesn't check out." The other says "I couldn't even find
  something that fits what you asked for."
- **Technical reasoning:** These are two genuinely different failure
  points in `init`'s resolution process — confirmed by hand: TF-037's
  error text and TF-043's error text are visibly, substantively different
  ("no available releases match" versus "doesn't match any of the
  checksums previously recorded").
- **Follow-up:** Which one would re-running `init` with no other change
  fix, and which wouldn't?
- **Common mistakes:** Treating every provider-install failure as the same
  category of problem and applying the same fix regardless.
- **Senior-level considerations:** Reading error text precisely enough to
  know which of these two genuinely different problems you're looking at
  before acting.

### 3. Why is deleting and regenerating the lock file the correct fix, rather than editing the hash by hand?

- **Professional answer:** Regenerating lets Terraform compute the real
  checksum of the actual package this environment has and record that —
  hand-editing a hash risks typing (or copying) an incorrect value that
  happens to silence the error without actually reflecting the real
  package's integrity.
- **Simple English:** Let the tool measure the real thing and write down
  what it actually found — don't guess or copy a number by hand.
- **Technical reasoning:** Confirmed by hand: deleting a stale lock file
  and re-running `init` produces a fresh hash that genuinely verifies
  against this environment's real mirrored package, with no verification
  disabled anywhere in the process.
- **Follow-up:** What would happen if you hand-edited the hash to a value
  that happened to be wrong in a different way?
- **Common mistakes:** Trying to "fix" the lock file by directly editing
  the recorded hash instead of regenerating it.
- **Senior-level considerations:** Recognizing that the *process* of
  regeneration, not just the resulting file content, is what preserves
  genuine integrity verification.

### 4. Why would disabling checksum verification (if such a flag exists) be the wrong fix even if it "works"?

- **Professional answer:** It removes the exact protection the lock file
  exists to provide — the whole point is catching a package that doesn't
  match what was previously trusted, and disabling that check means a
  genuinely different, possibly tampered or wrong package could install
  silently.
- **Simple English:** That's not fixing the lock — that's removing the
  lock entirely and hoping nothing bad walks through the door.
- **Technical reasoning:** This is the exact distinction this lab was
  designed around, per its own explicit constraint: "do not disable
  provider integrity verification."
- **Follow-up:** What's a legitimate, narrower use of any verification-
  skipping flag, if one exists, versus this incident's situation?
- **Common mistakes:** Reaching for the fastest-looking flag that makes
  the error disappear without checking what that flag actually disables.
- **Senior-level considerations:** Distinguishing "this flag makes the
  symptom go away" from "this flag is the correct remediation" — these
  are not the same question.

### 5. How could this incident happen between two teammates' machines specifically?

- **Professional answer:** If two developers' local provider sources
  (different registry mirrors, different platform builds, or — as in
  this lab — different offline mirrors) produce or fetch packages with
  different computed checksums for the "same" nominal version, whichever
  one commits the lock file first locks in a hash the other's environment
  won't match.
- **Simple English:** Two different computers can end up with two
  genuinely different copies of "the same version," and only one of
  those copies' fingerprints gets saved to the shared lock file.
- **Technical reasoning:** This is exactly the scenario this lab's
  `.terraform.lock.hcl.seed` comment describes — a hash computed by a
  different machine/mirror than the one currently running.
- **Follow-up:** What does a *real* registry's lock file carry
  (multiple `zh:` hashes per platform) that an offline mirror's typically
  doesn't, and why does that matter here?
- **Common mistakes:** Assuming "same version number" always means
  "identical package" across every possible source.
- **Senior-level considerations:** Understanding that a lock file ideally
  records every platform's hash it might need to verify against, and
  that an environment with only one recorded hash is more fragile to
  exactly this kind of cross-machine mismatch.

### 6. What would you check before assuming a checksum mismatch means something malicious happened?

- **Professional answer:** Check whether the mismatch is explained by a
  mundane cause first — a different platform, a different mirror
  configuration, a stale committed lock file from before an environment
  change — before escalating to a supply-chain-compromise investigation.
- **Simple English:** Rule out the boring explanation before assuming the
  scary one.
- **Technical reasoning:** The overwhelming majority of real-world
  checksum mismatches are mundane (platform/mirror differences, stale
  commits), but the *mechanism* that catches them is the same one that
  would also catch a genuinely tampered package — so the check itself
  stays valuable regardless of cause.
- **Follow-up:** What would make you escalate this from "routine fix" to
  "security investigation"?
- **Common mistakes:** Either dismissing every mismatch as routine without
  checking, or treating every one as a security incident without checking.
- **Senior-level considerations:** Having an actual decision process for
  this, rather than a fixed assumption in either direction.

### 7. Why might committing `.terraform.lock.hcl` to version control be official guidance, given it can cause exactly this incident?

- **Professional answer:** Committing it is still correct — it's what
  lets every teammate and CI run install the *same*, already-verified
  package instead of each independently trusting whatever they happen to
  fetch; the incident here isn't caused by committing the lock file, it's
  caused by the committed hash not matching this specific environment's
  actual package.
- **Simple English:** Committing the lock file is still the right call —
  the problem isn't that it was shared, it's that what got shared doesn't
  match what's actually here.
- **Technical reasoning:** The alternative (not committing it) would mean
  every environment resolves its own checksums independently with no
  shared guarantee at all — strictly worse for the exact integrity goal
  the lock file serves.
- **Follow-up:** What would change about your answer if this were a
  purely offline, single-developer environment with no shared mirror?
- **Common mistakes:** Concluding from this incident that lock files
  shouldn't be committed, when the actual lesson is about keeping
  mirrors/environments consistent.
- **Senior-level considerations:** Not over-correcting from a single
  incident into abandoning a generally-correct practice.

### 8. What's the relationship between this incident and reproducible builds more broadly?

- **Professional answer:** A dependency lock file is Terraform's specific
  instance of the general reproducible-build principle: record exactly
  what was verified once, and refuse to silently substitute something
  different later, in any language or tool ecosystem.
- **Simple English:** This is the same idea as a lockfile in any other
  programming language — "pin exactly what we tested," not "trust
  whatever shows up with the same name."
- **Technical reasoning:** The checksum-verification mechanism here is
  functionally identical in purpose to `package-lock.json`,
  `Gemfile.lock`, or similar mechanisms elsewhere — this isn't a
  Terraform-specific idea.
- **Follow-up:** Name one other ecosystem's lock-file mechanism and how
  its failure mode compares to this one.
- **Common mistakes:** Treating Terraform's lock file as a special,
  isolated concept rather than recognizing the pattern from elsewhere.
- **Senior-level considerations:** Transferring intuition about lock-file
  hygiene across ecosystems, rather than relearning it from scratch each
  time.

### 9. How would you explain to a new team member why `terraform init -upgrade` and "delete the lock file and re-init" are different operations with different risk profiles?

- **Professional answer:** `-upgrade` deliberately looks for newer
  versions satisfying the constraint and may change which version is
  selected; deleting the lock file and re-initializing with the *same*
  constraint and *same* intended version just regenerates the checksum
  record for the version already in use, without changing which version
  that is.
- **Simple English:** One might pick something newer. The other just
  re-proves the same thing you already had is what it says it is.
- **Technical reasoning:** The remediation in this lab specifically keeps
  the version constraint unchanged (`3.6.3`) — only the stale hash record
  is regenerated, which is a narrower, lower-risk operation than an
  upgrade.
- **Follow-up:** Why does this distinction matter for an incident response
  specifically, versus routine maintenance?
- **Common mistakes:** Conflating "fix the lock file" with "upgrade the
  provider" as the same action.
- **Senior-level considerations:** Choosing the narrowest operation that
  actually resolves the specific incident, rather than reaching for a
  broader command that happens to also clear the symptom.

### 10. What would a postmortem for this incident recommend to prevent recurrence across a whole team's environments?

- **Professional answer:** Standardizing on one provider source
  (registry or a single shared mirror) across every developer and CI
  environment, so checksum divergence between environments stops being
  possible in the first place, rather than relying on catching it after
  the fact each time.
- **Simple English:** Make sure everyone's pulling providers from the
  exact same place, so there's nothing left to disagree about.
- **Technical reasoning:** The root cause here is environment divergence
  in provider source, not any flaw in the checksum mechanism itself — so
  the systemic fix targets that divergence directly.
- **Follow-up:** What would this recommendation look like specifically
  for a team using this platform's offline mirror approach?
- **Common mistakes:** Recommending "always double-check the lock file
  before committing" as the fix, which is a vigilance-based mitigation,
  not a systemic one.
- **Senior-level considerations:** Preferring a fix that removes the
  *possibility* of recurrence over one that merely makes recurrence easier
  to notice.

---

## TF-044 — Silent Terraform Output Regression

### 1. Why is "the apply succeeded with no errors" not sufficient evidence that the configuration is correct?

- **Professional answer:** A successful apply only proves Terraform could
  build a valid execution plan and carry it out without any resource or
  expression error — it says nothing about whether the *values* produced
  match what's actually true or intended, especially behind a
  defensively-written expression that can mask a wrong answer without
  ever raising one.
- **Simple English:** No error just means nothing crashed. It doesn't mean
  the numbers coming out are the right numbers.
- **Technical reasoning:** This is the central, confirmed finding behind
  this lab's design: `try(jsondecode(resource.content).typo_key,
  fallback)` applies cleanly with zero errors or warnings while silently
  returning the wrong value.
- **Follow-up:** What would you check instead of (or in addition to) exit
  status to actually validate correctness?
- **Common mistakes:** Treating a clean `apply` exit code as equivalent
  to "the infrastructure is now correctly configured."
- **Senior-level considerations:** Building the habit of comparing
  outputs against ground truth (the resource's own real, applied data),
  not just checking for the absence of errors.

### 2. Why does `try()` fail to catch a reference to an undeclared resource, but succeed at catching a missing object key?

- **Professional answer:** A reference to an undeclared resource is a
  *static* error, detected while Terraform builds its configuration graph
  before any evaluation happens; `try()` only intercepts *runtime*
  evaluation errors, which is the category a missing key in a dynamically
  decoded object falls into.
- **Simple English:** One kind of mistake is caught before Terraform even
  starts "running" anything. The other only shows up while it's actually
  computing a value — and that's the kind `try()` can step in on.
- **Technical reasoning:** Confirmed directly by hand during this lab's
  design: wrapping a reference to a genuinely undeclared resource in
  `try()` still produces a hard `Reference to undeclared resource` error
  at `plan` time — `try()` never even gets a chance to intervene.
- **Follow-up:** What other examples of "static" versus "runtime" errors
  in Terraform can you think of?
- **Common mistakes:** Assuming `try()` is a universal safety net around
  any expression, regardless of what kind of error it might produce.
- **Senior-level considerations:** Knowing precisely which class of error
  `try()` can and cannot intercept — this is exactly the distinction that
  determined this lab's entire design, after an initial, different design
  turned out not to be genuinely reproducible.

### 3. What's a legitimate use of `try()` with a fallback, versus the misuse that caused this incident?

- **Professional answer:** Legitimate: a key or attribute that is
  genuinely, validly sometimes absent, where a sensible default is the
  correct behavior. Misuse: wrapping a lookup "defensively" around a key
  that should always be present, turning what should be a loud failure
  signal into a silent wrong answer.
- **Simple English:** `try()` is for "this might honestly not be there,
  and that's okay" — not for "I'm nervous this might break, so I'll hide
  it if it does."
- **Technical reasoning:** The fix in this lab correctly keeps `try()` in
  place and only corrects the *key* — because the defensive-read pattern
  itself is legitimate here; the bug was a typo, not the use of `try()`.
- **Follow-up:** How would you tell, reading someone else's code, which
  case a given `try()` call is?
- **Common mistakes:** Treating every `try()` in a codebase as
  automatically suspicious, or conversely as automatically fine, without
  asking what specific failure it's actually defending against.
- **Senior-level considerations:** Reviewing `try()` usage by asking "what
  specific, legitimate absence is this defending against?" — a `try()`
  with no good answer to that question is a smell.

### 4. How would you design a review practice to catch silent output regressions like this before they ship?

- **Professional answer:** Require that any output reading from a
  dynamic, unvalidated structure (like `jsondecode()` on free-form
  content) be checked against the resource's actual real content in review
  or in a test, not just read for syntactic correctness.
- **Simple English:** Don't just read the code and nod — actually compare
  what it claims against what's really there.
- **Technical reasoning:** Syntactic review alone cannot catch this —
  `jsondecode(x).replica_count` is perfectly valid syntax; the bug is
  purely in whether that key actually exists in `x`'s real content, which
  requires checking the data, not the code.
- **Follow-up:** How would `terraform test` (TF-024) help close this gap
  specifically?
- **Common mistakes:** Relying entirely on code review for a class of bug
  that code review alone structurally cannot catch.
- **Senior-level considerations:** Recognizing when a bug class needs a
  different kind of check (data-driven test, not code read) than the one
  currently in place, and advocating for adding it.

### 5. Why is "just hardcode the currently-correct value" explicitly the wrong fix, even though it would make the output match?

- **Professional answer:** It makes the output correct *right now, for
  this exact content*, but reintroduces exactly the silent-drift risk
  this incident is about — the next time the underlying content changes,
  the hardcoded value won't, and nothing will flag that disagreement
  either.
- **Simple English:** That doesn't fix the output reading the real data —
  it just makes today's wrong answer look right by coincidence, and
  tomorrow it'll be wrong again.
- **Technical reasoning:** This is exactly why TF-044's grading checks the
  *configuration* (the typo'd key must actually be gone), not just the
  *output value* — a hardcoded fix passes the value check but fails the
  configuration check, by design.
- **Follow-up:** How would you explain this distinction to someone who
  says "but the output is correct now, isn't that the whole point"?
- **Common mistakes:** Grading or reviewing only the symptom (is the
  output currently right) without checking whether the actual read
  mechanism was fixed.
- **Senior-level considerations:** Designing checks (and reviews) that
  can't be satisfied by a fix that happens to be correct today but is
  structurally still broken.

### 6. What would make this incident harder to catch in a larger, real module with many outputs?

- **Professional answer:** The sheer number of outputs to manually
  cross-check against real data grows, and without an automated
  comparison, a single wrong one among dozens is easy to miss —
  especially if, like here, the wrong value (a plausible-looking number
  like `0`) doesn't visually scream "obviously broken."
- **Simple English:** The more outputs there are, and the more normal the
  wrong number looks, the easier it is to miss among everything else.
- **Technical reasoning:** This lab's `0` fallback is specifically chosen
  to be plausible (looks like "scaled to zero," not like garbage), which
  is realistic — a genuinely broken-looking fallback value would have been
  caught immediately and wouldn't illustrate the actual risk.
- **Follow-up:** What kind of fallback value would make this bug *more*
  obvious, and why might a real engineer still choose the less-obvious
  one anyway?
- **Common mistakes:** Assuming a bug like this would always "look wrong"
  on inspection.
- **Senior-level considerations:** Designing fallback values (when `try()`
  genuinely is the right tool) to be as implausible as possible precisely
  so a real regression is more likely to be noticed, rather than blending
  in.

### 7. How does this incident connect to the broader principle of "fail loudly, not quietly"?

- **Professional answer:** A system that fails loudly on an unexpected
  condition gives you an immediate, actionable signal; one that fails
  quietly (returns a plausible-but-wrong default) defers discovery to
  whenever someone happens to notice the downstream consequence, which can
  be much later and much harder to trace back.
- **Simple English:** It's almost always better for something to yell
  "this is wrong" right away than to quietly limp along looking fine.
- **Technical reasoning:** `try()`'s fallback mechanism is, by design, a
  "fail quietly" tool — which is exactly why misusing it (wrapping
  something that should never actually be absent) converts a loud,
  immediate failure into a silent, deferred one.
- **Follow-up:** Can you think of another Terraform feature or pattern
  that embodies the opposite, "fail loudly" principle?
- **Common mistakes:** Treating "no errors" as an unambiguous good
  outcome, without asking whether something that *should* have errored
  was silenced instead.
- **Senior-level considerations:** Applying this principle as a general
  design lens across infrastructure code, not just as a one-off lesson
  about this specific `try()` misuse.

### 8. What's the difference between validating an output's *type* and validating its *value*?

- **Professional answer:** Type validation confirms the output is, say, a
  number — which `try(..., 0)` always satisfies, since `0` is a valid
  number. Value validation confirms it's the *correct* number, which
  requires comparing against the real underlying data, not just checking
  the shape.
- **Simple English:** Checking "is this a number" tells you almost
  nothing here — `0` passes that test perfectly while still being
  completely wrong.
- **Technical reasoning:** This is precisely why TF-044's grading uses
  `terraform_output_equals` (an exact value comparison against real
  applied state) rather than any kind of type or presence check — only an
  exact value comparison catches this specific bug.
- **Follow-up:** What's an example of a bug that a type check *would*
  catch but a value check wouldn't be needed for?
- **Common mistakes:** Treating "it's the right type and it's not null"
  as sufficient validation for any output.
- **Senior-level considerations:** Choosing the validation strength (type
  vs. presence vs. exact value) to match the actual risk — a silently
  wrong-but-well-typed value, as here, needs the strongest of the three.

### 9. How would you write a commit message or PR description explaining this fix to a reviewer who hasn't seen the incident?

- **Professional answer:** State explicitly what was wrong (the key name
  read by `manifest_replicas` didn't match the actual JSON key), why it
  went undetected (the `try()` fallback silenced the mismatch instead of
  erroring), and that the fix corrects the key rather than changing the
  defensive-read pattern itself.
- **Simple English:** Explain what was actually broken, why nothing
  complained about it, and that you fixed the specific typo — not the
  whole approach.
- **Technical reasoning:** A reviewer without this context could easily
  misread a one-line key-name change as trivial, missing that it's
  closing a silent-failure gap, not just a cosmetic correction.
- **Follow-up:** What would you want the reviewer to specifically verify
  before approving, beyond reading the diff?
- **Common mistakes:** A commit message that only says "fix output" with
  no explanation of why the old value was wrong or how it went unnoticed.
- **Senior-level considerations:** Writing commit history that teaches the
  next reader about a real failure mode, not just documenting a one-line
  change.

### 10. What would you add to a module's own documentation to prevent the next person from reintroducing this exact bug?

- **Professional answer:** A comment directly at the output (or in the
  module's README) stating explicitly which real field each
  `jsondecode()`-derived output reads from, and a note that any rename of
  that field in the resource's content must be mirrored in every output
  that reads it.
- **Simple English:** Write down, right next to the risky code, exactly
  what it's supposed to be reading — so the next change has something
  concrete to check against.
- **Technical reasoning:** The root vulnerability here is that nothing
  ties the output's key string to the resource's real schema at all —
  documentation is a cheap, direct way to at least make the dependency
  explicit for a human to check, even though it can't be mechanically
  enforced the way a typed schema would be.
- **Follow-up:** What would a stronger, mechanically-enforced version of
  this protection look like, if the underlying data had a real schema
  instead of free-form JSON?
- **Common mistakes:** Fixing the bug without leaving any trace of why it
  was risky, leaving the exact same trap for the next person who touches
  this code.
- **Senior-level considerations:** Treating documentation as part of the
  actual fix for a silent-failure bug, not an optional afterthought — the
  code fix alone doesn't prevent recurrence if nothing records why the
  key had to be exactly right.

---

## TF-045 — Terraform State Committed to Git

### 1. Why is a secret sitting in `terraform.tfstate` a different category of incident from the same secret sitting in a `.tf` source file?

- **Professional answer:** A `.tf` source file written correctly never
  contains the real secret value at all (it's passed in as a variable at
  apply time); state is where Terraform unavoidably records the real,
  resolved value regardless of how carefully the source was written — so
  this incident can happen even when every source-code hygiene practice
  was followed correctly.
- **Simple English:** Good source code never has the secret typed into it
  directly. State always ends up holding the real value anyway, no matter
  how careful the source code is.
- **Technical reasoning:** This is the same confirmed behavior underlying
  TF-041: `sensitive` marking changes CLI display, never state storage —
  state's plaintext nature is unconditional.
- **Follow-up:** Given that, why does "we never hardcode secrets in our
  `.tf` files" feel like, but isn't, a complete defense against this
  incident?
- **Common mistakes:** Believing good source-code secret hygiene alone
  prevents this class of incident.
- **Senior-level considerations:** Recognizing state as its own, separate
  attack surface that needs its own protection, independent of how
  disciplined the source code is.

### 2. Why doesn't adding the right `.gitignore` entry today fix the fact that the secret is already in history?

- **Professional answer:** `.gitignore` only affects what git tracks
  *going forward* — it has no effect on commits that already exist; the
  secret remains present in every clone that already has those commits,
  permanently, regardless of any future `.gitignore` change.
- **Simple English:** Telling git to stop tracking the file from now on
  doesn't erase what it already recorded in the past.
- **Technical reasoning:** Git's object history is immutable by design
  unless deliberately rewritten (which this lab explicitly does not ask
  for, and treats as not actually solving the problem anyway — see
  question 3).
- **Follow-up:** What's the one thing that genuinely neutralizes an
  already-committed secret, regardless of what happens to the repository?
- **Common mistakes:** Treating the `.gitignore` fix as if it retroactively
  protects the already-exposed value.
- **Senior-level considerations:** Clearly separating "stop this from
  happening again" (the `.gitignore` fix) from "deal with what already
  happened" (rotation) as two genuinely different, both-necessary actions.

### 3. Why does this lab explicitly reject rewriting git history as "the fix," even though tools exist to remove a file from every past commit?

- **Professional answer:** Rewriting history can remove the file from the
  repository's current object graph, but does nothing about any clone that
  already exists independently — anyone who already pulled the repository
  still has every old commit, unaffected by what happens to the shared
  copy afterward.
- **Simple English:** Scrubbing your own copy doesn't reach into
  everyone else's copy and erase it there too.
- **Technical reasoning:** Once a commit has been fetched/cloned, it
  exists as an independent, complete copy of that history on whatever
  system pulled it — rewriting the "canonical" repository's history has no
  retroactive effect on copies that already diverged from it.
- **Follow-up:** Under what narrow circumstances might history rewriting
  still be worth doing, even knowing this limitation?
- **Common mistakes:** Treating history rewriting as equivalent to
  "undoing" the exposure, the way `git revert` undoes a bad commit's
  effect on the current working tree.
- **Senior-level considerations:** This is precisely the reasoning TF-045's
  grading requires students to engage with specifically (the "cloned"
  check) rather than accept a generic "it's risky" dismissal — a genuinely
  understood answer names *why* it's risky, not just that it is.

### 4. What's the actual, correct remediation once a real credential has been committed to git, in priority order?

- **Professional answer:** Rotate the real credential first and
  immediately (treat it as already compromised, regardless of whether
  anyone can prove it was actually viewed) — then fix the repository
  hygiene going forward (`.gitignore`), and separately decide whether
  history rewriting is still worth doing for other reasons (repository
  cleanliness, compliance requirements) with full knowledge it doesn't
  undo the exposure.
- **Simple English:** Change the real password first, assuming the worst.
  Then stop it from happening again. Cleaning up the old commits is
  optional and doesn't actually undo anything.
- **Technical reasoning:** Rotation is the only action in this list that
  genuinely changes the risk — everything else either prevents recurrence
  or tidies appearance, neither of which un-exposes what's already out.
- **Follow-up:** Why "rotate first," specifically, rather than "investigate
  first, then rotate if warranted"?
- **Common mistakes:** Treating investigation (figuring out exactly who
  saw it) as a prerequisite to rotation, delaying the one action that
  actually matters.
- **Senior-level considerations:** Defaulting to the conservative,
  assume-compromised action immediately, and treating "how bad was it
  really" as a parallel, non-blocking investigation.

### 5. How would you assess the actual blast radius of a secret committed to an internal repository like this one?

- **Professional answer:** Enumerate everyone and everything that has ever
  had read access to the repository for the entire window the secret has
  been present — every contributor, every CI system, every integration —
  not just whoever is known to have actually opened that specific file.
- **Simple English:** Count everyone who *could* have seen it, not just
  who you know actually looked.
- **Technical reasoning:** Access logs for an internal git repository
  often don't record which specific files within a clone were actually
  opened — so "could have accessed" is usually the only honestly provable
  bound, and the only safe one to act on.
- **Follow-up:** How would your answer change if the repository were
  public rather than internal?
- **Common mistakes:** Narrowing the blast radius to "people we know
  looked at this file," which is usually unprovable and almost certainly
  an undercount.
- **Senior-level considerations:** Defaulting to the maximal, provable
  access boundary for impact assessment, rather than a comforting but
  unverifiable narrower one.

### 6. Why does this incident's severity not depend on whether the credential is "just" a training/internal-tools value?

- **Professional answer:** The process and discipline being assessed here
  — correct blast-radius thinking, correct rotation-first instinct,
  correct rejection of history-rewriting as a complete fix — is exactly
  the same regardless of what the credential actually guards; treating a
  "less important" secret casually builds the wrong habit for when it
  matters most.
- **Simple English:** The real skill is how you *respond*, and that
  should be the same whether or not this particular secret turns out to
  matter a lot.
- **Technical reasoning:** There is no mechanism distinguishing
  "important" from "unimportant" secrets in Terraform's state model — the
  response process has to be uniform by discipline, not by case-by-case
  judgment made under pressure.
- **Follow-up:** How would you build this uniform discipline into a team's
  actual incident-response runbook, rather than relying on individual
  judgment in the moment?
- **Common mistakes:** Triaging rotation urgency based on a snap judgment
  of "how important is this probably," made during the stress of
  discovering the incident.
- **Senior-level considerations:** Designing a runbook that removes this
  judgment call entirely — any committed credential triggers the same
  response, every time.

### 7. What would you want to see in an actual communication to the security team and other contributors about this incident?

- **Professional answer:** What was exposed (naming the specific
  credential, not its value), the exposure window, who had access during
  that window, the current rotation status, and what's changed in the
  repository to prevent recurrence — written so a recipient can act
  without needing to ask follow-up questions first.
- **Simple English:** Tell them exactly what leaked, for how long, who
  could've seen it, whether it's been fixed yet, and what's different now
  — all in one message, so they don't have to chase you for the basics.
- **Technical reasoning:** This mirrors exactly the structure TF-045's
  `INCIDENT-RESPONSE.md` requires, and is deliberately modeled on what a
  real incident communication needs to contain to be actionable on
  receipt.
- **Follow-up:** What should explicitly *not* appear in this
  communication, and why?
- **Common mistakes:** Pasting the actual secret value into the
  communication "for completeness" — which is itself a second exposure.
- **Senior-level considerations:** Writing incident communications that
  name the credential and its handling without ever reproducing the
  secret value itself, even in a "secure" internal channel.

### 8. Why might pasting the leaked credential's value into the incident report itself be a mistake?

- **Professional answer:** It creates a new, additional copy of the
  secret in yet another system (the incident tracker, chat, email) with
  its own access list and retention policy, expanding the exposure
  instead of containing it.
- **Simple English:** Copy-pasting the actual secret into your incident
  writeup just spreads it to one more place.
- **Technical reasoning:** This is exactly why TF-045's own requirements
  ask students to name the exposed *field* (`db_admin_password`), never
  its value — the lab's own grading was deliberately designed not to
  require or reward reproducing the secret anywhere.
- **Follow-up:** How would you redact an example or screenshot that
  happens to contain the real value, if one needed to be attached as
  evidence?
- **Common mistakes:** Treating "it's already leaked once, so one more
  copy doesn't matter" as a reasonable justification.
- **Senior-level considerations:** Applying the same discipline to
  incident-response artifacts themselves as to the original system — the
  report shouldn't become a second leak vector.

### 9. How would you distinguish, when reviewing a student's `INCIDENT-RESPONSE.md`, between genuinely demonstrated understanding and keyword-matching to pass automatic checks?

- **Professional answer:** Look for whether each required section
  specifically engages with *this* incident's facts (the actual
  credential name, the actual repository's history, a real-sounding
  rotation action) versus generic language that would equally fit any
  incident report with the right headings swapped in.
- **Simple English:** Ask: could this exact paragraph be copy-pasted into
  a totally different incident report and still make sense? If yes,
  that's a red flag.
- **Technical reasoning:** This is the precise limitation this document
  states plainly in its own introduction: automatic grading proves
  structure and the presence of specific required facts, not reasoning
  quality — a human reviewer has to supply the part the automation can't.
- **Follow-up:** What specific phrase in a student's "why we do not
  rewrite history" section would convince you they actually understood
  it, versus just satisfied the required keyword?
- **Common mistakes:** Treating a passing grade from the automatic checks
  as proof the student's understanding is solid.
- **Senior-level considerations:** This question is itself the exact
  skill a senior reviewer needs across every written artifact in this
  entire ten-lab series, not just TF-045 — recognizing the gap between
  "passes the check" and "demonstrates the understanding the check was a
  proxy for."

### 10. What organizational change would you propose after this incident to prevent the *next* repository from making the same mistake, not just this one?

- **Professional answer:** A standard, shared `.gitignore` template for
  every new Terraform repository that already excludes `*.tfstate`,
  `*.tfstate.backup`, and `.terraform/` from creation, rather than relying
  on each new repository's creator to remember to add those entries
  individually.
- **Simple English:** Make the safe default the thing everyone starts
  with, instead of hoping everyone remembers to add it themselves.
- **Technical reasoning:** This incident's root cause — a missing
  `.gitignore` entry — is trivially preventable by default at repository
  creation time, which is strictly more reliable than per-repository
  vigilance after the fact.
- **Follow-up:** What would you check to confirm this template is
  actually being used across existing repositories, not just new ones?
- **Common mistakes:** Proposing only a fix for *this* repository, without
  addressing why every other Terraform repository at the company is
  equally exposed to the same root cause.
- **Senior-level considerations:** Generalizing a single incident's fix
  into an organization-wide default — the difference between closing one
  ticket and actually reducing the organization's future incident rate.
