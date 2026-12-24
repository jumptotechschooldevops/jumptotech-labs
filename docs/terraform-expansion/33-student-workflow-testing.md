# TF-EXPANSION-005B — Student Workflow Testing (Phase 4)

## 1. What this phase asked for, and the environment constraint it ran into

"Perform browser-based student workflow testing using the isolated local
development environment." No Chrome browser automation tool was connected
in this session, so Playwright (already a project dependency,
`node_modules/playwright`) was used directly to drive a real, local
headless Chromium browser against the isolated `jtt-005b-qa` stack —
genuinely rendering pages and following genuine HTTP redirects, not a
simulation.

## 2. The real, structural blocker: no browser sign-in without an identity provider

The isolated stack's API reports `mode: "development"`,
`signInAvailable: false` — by design (`apps/web/src/components/AuthGate.tsx`
shows "This deployment has no identity provider configured" and gates the
entire application behind it). This is the same finding
`29-end-to-end-validation.md` already recorded for TF-EXPANSION-005A: the
development-identity header (`Authorization: Developer <subject>`) that
Phase 1 of this task used for all 35 labs' API testing has no browser
equivalent — it is an API convenience, not a sign-in path, and correctly
so (a header any caller can set to claim any identity has no business
being honored from a browser context).

## 3. What was attempted to close it, and what that attempt found

The platform already contains a test-only OIDC stub built for exactly
this situation (`e2e/oidc-provider/server.mjs`), used by the existing
browser-E2E harness (`e2e/stack.sh`, `e2e/docker-compose.e2e.yml`). That
harness could not be used directly: it explicitly sets
`TERRAFORM_PROVIDER_ENABLED: "false"` and is scoped to the Linux track
only.

A scratch compose overlay was written (not committed, not touching any
tracked file) that reused the *same* unmodified OIDC stub image/script via
a read-only bind mount, pointed the api at it with `AUTH_MODE: oidc`, and
deliberately left `TERRAFORM_PROVIDER_ENABLED` at its default (`true`).
Brought up alongside the existing `jtt-005b-qa` stack:

- `/auth/config` correctly reported `mode: "oidc"`, `signInAvailable: true`.
- The terraform provider remained `available: true` throughout.
- A real Playwright browser session: loaded the web app, found and clicked
  the real "Sign in" button, was genuinely redirected to the OIDC stub's
  real login form (served by the stub, not mocked), submitted a username,
  and was redirected back to the application's own origin — four real,
  observed HTTP round-trips through the real OIDC authorization-code
  flow.
- **The sign-in did not actually complete.** The app's own UI correctly
  displayed "Sign-in did not complete / Press Sign in to try again"
  rather than a signed-in view. The API's own log named the cause
  precisely: `auth.callback.failed … AUTH_INVALID_TOKEN — The identity
  provider refused to exchange the authorization code.`

## 4. Root cause: not isolated, and not claimed as a platform defect

The authorization step succeeded (the login form rendered and accepted a
submission); the failure is in the server-to-server token exchange
between the api container and the OIDC stub — a step with no browser
visibility to inspect directly. A brief, bounded diagnostic pass
confirmed the OIDC stub's own discovery document was well-formed and that
a manually-constructed `/authorize` request failed only on an
intentionally-omitted parameter (`nonce`), not on anything resembling the
real failure. Further isolation (e.g., instrumenting the token endpoint
directly) was not pursued past that point, per this task's own
instruction: "If one test is blocked, document the reason and continue
the remaining tests."

**This is not reported as a platform defect.** The same OIDC stub, the
same client-credential-based token exchange, and the same
confidential-client code path are already exercised successfully by the
existing browser-E2E suite (`docs/development/browser-e2e-private-beta.md`
§7, "REAL WITH TEST CONFIGURATION") using `e2e/stack.sh`'s own
generated configuration. The most likely explanation is a parameter this
task's hand-assembled scratch overlay omitted or mismatched relative to
what `e2e/stack.sh` generates automatically (cookie domain/`SameSite`
behavior, a redirect-URI byte-for-byte mismatch, or similar) — not a
defect in the production OIDC code path itself, which this task did not
modify. Confirming that precisely would mean either extending the
existing e2e harness's scope (a larger change this task was told not to
make casually) or a dedicated debugging session of this test
infrastructure, neither of which fits this phase's proportionate scope.

## 5. What was, and was not, verified about the student workflow

**Verified, genuinely:**

- The web app serves and renders correctly in a real browser.
- `AuthGate` correctly reports the deployment's actual auth mode and
  degrades honestly (no broken sign-in button, no silent failure) when no
  identity provider is configured.
- The full session lifecycle every browser-driven workflow would
  ultimately call into — session creation, sandbox provisioning, starter
  files, incorrect-submission rejection, correct-solution grading,
  progress persistence, termination, cleanup — was independently
  confirmed for all 35 labs via the real HTTP API and real Docker
  sandboxes in Phase 1 (`31-full-integration-audit.md`,
  `29-end-to-end-validation.md`). The browser is a client on top of this;
  it does not implement any of this logic itself.
- A real OIDC authorization-code flow was exercised through four genuine
  HTTP round-trips before failing at the token-exchange step.

**Not verified:** a completed, signed-in, point-and-click browser session
— clicking a Terraform lab card, pressing Start, watching a terminal
connect, typing commands, and seeing a grading result rendered in the UI.
This remains the one genuinely untested layer across this entire
two-task audit (TF-EXPANSION-005A and -005B combined), and is named
explicitly, not implied to be covered by the API-level testing above.

## 6. Recommendation

A dedicated pass to either (a) extend `e2e/stack.sh`/`docker-compose.e2e.yml`
to optionally enable the Terraform provider for exactly this kind of
testing, or (b) debug this task's scratch overlay to a working state and
fold the working configuration into a reusable fixture, would close this
gap. Given the browser is a thin client over an API layer already proven
correct for all 35 labs, this is reasonably judged lower risk than it
would be for a platform whose grading logic lived in the browser itself —
but it is real, uncovered surface, not nothing.
