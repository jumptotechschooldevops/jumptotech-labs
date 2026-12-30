# CYBER-EXPANSION-003 browser checkpoint

The 40-lab handoff contained 51 uncommitted paths. These were 20 definitions,
20 seed scripts, three new reports and eight tracked edits to documentation,
track and path metadata and grading tests. All 40 IDs appear exactly once in
each path. The catalog contained 157 definitions without errors or warnings.

## Test boundary

Playwright drove headless Chromium against an isolated Compose project
using a local OIDC test issuer, PostgreSQL, sandboxd, terminal, API and web.
The web and service images came from the local cache. API and verifier
sources and the lab catalog were mounted from the checkout. The Linux
sandboxes had no external network. These tests exercise a local build,
not a deployed identity service or a fresh web image build.

For each lab use a distinct synthetic user. Sign in, open the detail route,
launch the lab and wait for a connected terminal. Verify before solving,
open a hint, enter the solution in xterm, verify, reload and check the
completed state. End the session and read the same user's progress.
For 021–040 submit the selected records without the report before completing
the task. The initial 023 run reached completion and exceeded a 20-second
wait for teardown. The repeat used a new identity and a longer wait.

## Grading and isolation

CYB-007 now grades the full active configuration in its teaching fixture.
It rejects commented and duplicate directives, requires the unrelated five
settings and keeps the SFTP subsystem last. This is a fixture convention.
No live SSH service is tested. The earlier limitation in reports 13 and 15
about satisfying the grade with comments has been addressed.

The repeatable browser test in `e2e/tests/cybersecurity.spec.ts` submits a
commented solution then a correct one. A second signed-in context receives
404 for another student's terminal, check, reset and delete endpoints.
The first lab also checked session read isolation. On a running local test
stack use the repository Playwright configuration with the E2E environment
set and select this spec. The checkpoint run used a temporary configuration
for an installed Chromium binary and loopback origin.

## API investigation

The earlier intermittent metrics test read a session ID before checking
that setup succeeded. Its start uses a fake Kubernetes provider and an
in-memory store. The failure happened before the ownership guard was called.
Five serial runs passed (25 test executions). A new assertion reports the
start status and structured error before accessing the session. The original
response was unavailable, so the underlying start failure remains unexplained.
The separate issuer-port conflict was unrelated.

Typechecking, 50 cybersecurity verifier tests, 24 targeted API tests and
27 path and label tests passed. The first 20 mutation tests construct
positive states from the requirement definitions. They test grading behavior
and do not independently verify the instructional answer key.
