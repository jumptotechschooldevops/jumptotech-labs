#!/usr/bin/env bash
# CYBER-005 — offline, reproducible re-check of the Phase 4 recovery evidence
# claimed by commit "Fix run-local.sh's database_tests/backup_restore for the
# current schema" (run-local.sh's hardcoded counts 37, 14, 92).
#
# This script re-runs ONLY the two legs of that evidence that need no Docker
# daemon and no PostgreSQL server — services/verifier's cybersecurity grading
# suite and apps/api's instructor-review (cyber-materials) suite — and checks
# their counts against the exact numbers run-local.sh asserts. It does NOT
# touch the real-database persistence suites (37 tests) or the full
# db-restore-drill.sh rehearsal: those need a throwaway Postgres container,
# which is the heavy Mac-Docker test this release explicitly avoids repeating
# here. For those, this script only checks static shape: the migrations and
# scripts referenced still exist and still name the tables the evidence
# claims they fingerprint.
#
# No Docker, no network, no production system. Safe to run anywhere this repo
# is checked out with `npm ci` already done.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

fail=0
pass() { printf '  PASS: %s\n' "$*"; }
bad()  { printf '  FAIL: %s\n' "$*" >&2; fail=1; }
nt()   { printf '  NOT TESTED: %s\n' "$*"; }

expect_count() {
  local label=$1 json=$2 want=$3 got
  got=$(node -e '
    const r = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
    console.log(r.numPassedTests);
    if (r.numFailedTests || r.numTotalTests !== r.numPassedTests) process.exitCode = 1;
  ' "$json") || { bad "$label: a test failed (see $json)"; return; }
  if [[ "$got" != "$want" ]]; then
    bad "$label: expected $want passing tests, got $got — run-local.sh's hardcoded count is stale, update it"
  else
    pass "$label: $got/$got passing, matches run-local.sh's recorded evidence"
  fi
}

echo "1/4 Cybersecurity grading suite (services/verifier, no database)"
out=$(mktemp)
if npx vitest run --root services/verifier test/cybersecurity.test.ts \
     --reporter=json --outputFile.json="$out" >/dev/null 2>&1; then
  expect_count "cyber-grading" "$out" 92
else
  bad "cyber-grading suite failed to run — see services/verifier/test/cybersecurity.test.ts"
fi
rm -f "$out"

echo "2/4 Instructor-review suite (apps/api cyber-materials, no database)"
out=$(mktemp)
if npm test --workspace @jumptotech/api -- --no-file-parallelism \
     --reporter=json --outputFile.json="$out" \
     test/cyber-materials.test.ts test/cyber-materials-relocation.test.ts >/dev/null 2>&1; then
  expect_count "instructor-review" "$out" 14
else
  bad "instructor-review suite failed to run"
fi
rm -f "$out"

echo "3/4 Real-database persistence suite (37 tests claimed) — static shape only"
nt "not re-run here: needs a throwaway PostgreSQL container (make test-db / RUN_DB_TESTS=1)"
for f in progress-persistence-integration.test.ts auth-persistence-integration.test.ts \
         access-persistence-integration.test.ts session-events-persistence-integration.test.ts; do
  [[ -f "apps/api/test/$f" ]] && pass "apps/api/test/$f exists" || bad "apps/api/test/$f is missing"
done
echo "  To actually reproduce the 37: RUN_DB_TESTS=1 TEST_DATABASE_URL=<throwaway> \\"
echo "    npm test --workspace @jumptotech/api -- --no-file-parallelism test/progress-persistence-integration.test.ts \\"
echo "    test/auth-persistence-integration.test.ts test/access-persistence-integration.test.ts \\"
echo "    test/session-events-persistence-integration.test.ts"

echo "4/4 Backup/restore fingerprint and negative control — static shape only"
nt "not re-run here: needs the full pilot stack (scripts/cyber-release/run-local.sh) or make db-restore-drill"
rl=scripts/cyber-release/run-local.sh
if [[ -f "$rl" ]]; then
  for table in lab_progress lab_attempts access_entitlements; do
    grep -q "table $table " "$rl" && pass "run-local.sh fingerprints $table" || bad "run-local.sh no longer fingerprints $table"
  done
  grep -q 'truncated or corrupt' "$rl" && pass "run-local.sh still asserts the truncated-archive negative control" \
    || bad "run-local.sh no longer checks the truncated-archive refusal reason"
else
  bad "$rl is missing"
fi
[[ -f scripts/db-restore-drill.sh ]] && pass "scripts/db-restore-drill.sh (the full real-Postgres drill) exists" \
  || bad "scripts/db-restore-drill.sh is missing"

echo
if (( fail )); then
  echo "RESULT: at least one re-check FAILED or evidence is stale — do not treat run-local.sh's claimed counts as current."
else
  echo "RESULT: the two DB-free legs (92, 14) reproduce exactly; the DB-dependent legs (37, and the restore drill) are NOT TESTED here by design and still rest on the evidence already recorded for them."
fi
exit "$fail"
