# Internal replay protocol

From the repository root with installed dependencies, use a clean disposable
working directory for generated output. Copy the test to the root only when
the temporary name is free. Run the file as a whole, with a single worker.

As of JTT-CYBERSECURITY-INSTRUCTOR-PROTECTION-002, the fixture lives outside
the repository's public tree at
`instructor-protected/cybersecurity/audit/replay.test.ts.txt` (this
worktree only; not fetched by a fresh checkout). Adjust the path below if
running from a different location.

~~~sh
mkdir .cyb004
cp -n instructor-protected/cybersecurity/audit/replay.test.ts.txt cyb004-audit.test.ts
node_modules/.bin/vitest run cyb004-audit.test.ts --maxWorkers=1
~~~

The synthetic input generator derives passing values from requirements,
then changes one property. Use the independent seed selections and negative
controls in services/verifier/test/cybersecurity.test.ts as a complement.
The snapshot column is the supplied evidence/results.json. Baseline is the
worktree before remediation. Preserve original scenario names when joining
by lab and name. Initial observation fixtures now supply root receipts.
Preserved documents include their exact terminal newline. The two-token
mutation explicitly replaces the entire email. Restricted Runas now changes
root to root:root. The historical name “source deny first” now moves the
destination denial before the overlapping allow and uses the new fallback.
The generic 020 rubric concatenates rows in declaration order and should
fail. The reordered policy is its positive control.

The browser runner is recorded as text to prevent automatic discovery.
It requires a disposable local OIDC, Linux sandbox and database stack on
127.0.0.1:26702 with Chromium installed at the indicated local path.
Copy `instructor-protected/cybersecurity/audit/browser.cjs.txt` into .cyb004 as browser.cjs and run
`node .cyb004/browser.cjs 1 60`. Use fresh progress records for each run.
The commands exercise technical transitions with known answers. The script
cannot assess reasoning. Never point it at shared or production services.
