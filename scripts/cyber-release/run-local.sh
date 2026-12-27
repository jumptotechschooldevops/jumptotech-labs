#!/usr/bin/env bash
# Local Cybersecurity runtime acceptance. Use the regular Mac terminal.
set -euo pipefail
umask 077

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
if [[ ${1:-} != --clean-env ]]; then
  exec env -i HOME="$HOME" PATH="$PATH" /bin/bash "$script_dir/run-local.sh" --clean-env "$@"
fi
shift
case "${1:-}" in
  --help)
    echo "Usage: bash scripts/cyber-release/run-local.sh [--preflight]"
    echo "Uses fresh local Docker resources and worktrees. No existing volumes or databases are removed."
    exit 0 ;;
  ''|--preflight) ;;
  *) echo "Unknown option: $1" >&2; exit 2 ;;
esac
[[ $# -le 1 ]] || exit 2

fail() { printf '%s\n' "$*" >&2; exit 1; }
for command in docker node npm git openssl; do
  command -v "$command" >/dev/null || fail "Missing command: $command"
done
[[ $(uname -s) == Darwin ]] || fail "Run this launcher on the Mac with Docker Desktop."
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major === 24 || major === 22 && minor >= 12 ? 0 : 1)' ||
  fail "Use Node.js 22.12+ or 24."
repo=$(git -C "$script_dir" rev-parse --show-toplevel)
df -h "$repo"

# Never inherit a remote daemon. Check the effective endpoint before connecting.
export DOCKER_CONTEXT=desktop-linux
socket=$(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') ||
  fail "Docker Desktop context desktop-linux is unavailable."
[[ "$socket" == "unix://$HOME/.docker/run/docker.sock" ]] ||
  fail "Unexpected Docker Desktop endpoint: $socket"
blocked=0
docker version --format '{{.Server.Version}}' || blocked=1
docker compose version || blocked=1
ports=$(node --input-type=module - <<'JS'
import { createServer } from 'node:net';
const servers = [];
try {
  for (let i = 0; i < 5; i++) {
    const server = createServer();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    servers.push(server);
  }
  console.log(servers.map(server => server.address().port).join(' '));
} finally {
  for (const server of servers) server.close();
}
JS
) || blocked=1
(( blocked == 0 )) || fail "Docker Desktop or TCP loopback is unavailable. Run from the normal Mac terminal before continuing."
printf 'Available loopback ports during preflight: %s\n' "$ports"
[[ ${1:-} != --preflight ]] || exit 0

pilot_catalog="$HOME/jtt-cyber-pilot-012-private/labs"
[[ -d "$pilot_catalog/cybersecurity" ]] || fail "Restricted pilot catalog missing: $pilot_catalog"
read -r web api terminal db oidc <<< "$ports"
sha=$(git -C "$repo" rev-parse HEAD)
git -C "$repo" merge-base --is-ancestor a43df73929b6feaa0362a7a579e92e62ce693c1d "$sha" ||
  fail "Run from the committed Cybersecurity RELEASE-004 branch."

run_dir=$(mktemp -d "$HOME/jtt-cyber-r004.XXXXXX")
token=$(openssl rand -hex 6)
project="jtt-cyber-r004-$token"
image="jumptotech/lab-linux:$project"
pilot="$run_dir/pilot"
full="$run_dir/all60"
printf 'Run directory: %s\nCandidate: %s\nCompose project: %s\n' "$run_dir" "$sha" "$project"
printf 'sha=%s\nproject=%s\nweb=%s\napi=%s\nterminal=%s\npostgres=%s\noidc=%s\n' \
  "$sha" "$project" "$web" "$api" "$terminal" "$db" "$oidc" >"$run_dir/run.txt"
for resource in container volume network; do
  flags=(-q)
  if [[ "$resource" == container ]]; then flags+=(-a); fi
  existing=$(docker "$resource" ls "${flags[@]}" --filter "label=com.docker.compose.project=$project") ||
    fail "Could not check $resource ownership."
  [[ -z "$existing" ]] || fail "Project collision for $resource: $project"
done
# A fresh tag may be absent. Refuse to overwrite it if someone already uses it.
if docker image inspect "$image" >/dev/null 2>&1; then fail "Image tag already exists: $image"; fi

git -C "$repo" worktree add --detach "$pilot" "$sha"
git -C "$repo" worktree add --detach "$full" "$sha"
(cd "$pilot" && npm ci --no-audit --no-fund)
(cd "$full" && npm ci --no-audit --no-fund)

export E2E_PROJECT="$project" E2E_WEB_PORT="$web" E2E_API_PORT="$api"
export E2E_TERMINAL_PORT="$terminal" E2E_POSTGRES_PORT="$db" E2E_OIDC_PORT="$oidc"
export E2E_LINUX_SANDBOX_IMAGE="$image" E2E_LABS_DIR="$pilot_catalog"
export E2E_BROWSER_MATRIX=1 E2E_PILOT_CATALOG=1 E2E_CHROMIUM_SANDBOX=1
export E2E_BASE_URL="http://127.0.0.1:$web" E2E_API_URL="http://127.0.0.1:$api"
export E2E_RUNTIME_OWNER_ID="$project"
export PLAYWRIGHT_BROWSERS_PATH="$run_dir/browsers"

# Preserve independent results after a phase fails. Each log and JSON file is
# local to this run. The launcher never calls compose down, prune or rm.
failures=0
phase() {
  local name=$1
  shift
  printf '\n[%s]\n' "$name"
  if "$@" >"$run_dir/$name.log" 2>&1; then
    last_status=0
    printf '%s PASS\n' "$name" | tee -a "$run_dir/status.txt"
  else
    last_status=1
    failures=$((failures + 1))
    printf '%s FAIL (see %s.log)\n' "$name" "$name" | tee -a "$run_dir/status.txt"
    tail -12 "$run_dir/$name.log"
  fi
}

check_browser_counts() {
  node -e '
    const s = require(process.argv[1]).stats;
    console.log(JSON.stringify(s));
    if (s.expected !== 24 || s.unexpected || s.flaky || s.skipped) process.exitCode = 1;
  ' "$run_dir/playwright.json"
}
check_vitest_counts() {
  node -e '
    const r = require(process.argv[1]);
    const counts = { passed: r.numPassedTests, failed: r.numFailedTests, skipped: r.numPendingTests + r.numTodoTests };
    console.log(JSON.stringify(counts));
    const wanted = Number(process.argv[2]);
    if (!counts.passed || counts.failed || r.numTotalTests !== counts.passed ||
        (wanted && counts.passed !== wanted)) process.exitCode = 1;
  ' "$1" "$2"
}
browser_tests() (
  cd "$pilot" &&
    PLAYWRIGHT_JSON_OUTPUT_FILE="$run_dir/playwright.json" node_modules/.bin/playwright test \
      --config e2e/playwright.config.ts --reporter=list,json \
      cybersecurity platform-005-full-cycle five-students instructor-classroom student-isolation student-layout &&
    check_browser_counts
)
install_browsers() (
  cd "$pilot" && node_modules/.bin/playwright install chromium webkit firefox
)
sweep() (
  cd "$1" || exit
  export RUNTIME_OWNER_ID="$project-$2" CYBER_RUNTIME_SCOPE="$2"
  export LINUX_SANDBOX_IMAGE="$image" CYBER_RUNTIME_LABS_DIR="$pilot_catalog" RUN_INTEGRATION_TESTS=1
  export KUBECONFIG="$PWD/e2e/fixtures/kubeconfig-unavailable.yaml"
  local_result="$run_dir/runtime-$2.json"
  npm test --workspace @jumptotech/api -- --no-file-parallelism \
    --reporter=default --reporter=json --outputFile.json="$local_result" test/catalog-runtime-integration.test.ts &&
    check_vitest_counts "$local_result" "$3"
)

container_for() {
  local id
  id=$(docker ps -q --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$1") || return
  [[ "$id" =~ ^[0-9a-f]{12,64}$ ]] || { echo "Expected exactly one $1 container in $project" >&2; return 1; }
  printf '%s\n' "$id"
}

database_tests() (
  cd "$pilot" || exit
  local pg password
  pg=$(container_for postgres) || exit
  password=$(sed -n 's/^POSTGRES_PASSWORD=//p' e2e/.stack/stack.env)
  [[ "$password" =~ ^[0-9a-f]{64}$ ]] || exit 1
  docker exec -u postgres "$pg" createdb -U jumptotech cyber_r004_contract || exit
  export RUN_DB_TESTS=1
  export TEST_DATABASE_URL="postgresql://jumptotech:$password@127.0.0.1:$db/cyber_r004_contract"
  npm test --workspace @jumptotech/api -- --no-file-parallelism \
    --reporter=default --reporter=json --outputFile.json="$run_dir/database.json" \
    test/assignments-integration.test.ts test/cyber-review-integration.test.ts \
    test/assignments-exams-integration.test.ts test/certification-expiry-integration.test.ts \
    test/progress-persistence-integration.test.ts &&
    check_vitest_counts "$run_dir/database.json" 0
)

backup_restore() (
  cd "$pilot" || exit
  local pg app archive
  pg=$(container_for postgres) || exit
  app=$(container_for api) || exit
  docker stop "$app" >/dev/null || exit
  # Only this run's API is stopped. Bring it back even if a comparison fails.
  trap 'status=$?; docker start "$app" >/dev/null || status=1; exit "$status"' EXIT
  export JTT_DB_CONTAINER="$pg" JTT_DB_NAME=jumptotech_labs JTT_DB_USER=jumptotech
  export BACKUP_DIR="$run_dir/backups" BACKUP_STATUS_DIR="$run_dir/backup-status" BACKUP_RETENTION_DAYS=0
  fingerprint() {
    docker exec -i -u postgres "$pg" psql -XqAt -v ON_ERROR_STOP=1 -U jumptotech -d "$1" \
      < scripts/db-restore-drill/fingerprint.sql
  }
  fingerprint "$JTT_DB_NAME" >"$run_dir/source-fingerprint.txt" || exit
  grep -Eq '^table lab_progress [1-9][0-9]* ' "$run_dir/source-fingerprint.txt" &&
    grep -Eq '^table assignment_books [1-9][0-9]* ' "$run_dir/source-fingerprint.txt" ||
    { echo "Pilot database does not yet contain the required synthetic progress and grades."; exit 1; }
  archive=$(bash scripts/db-backup.sh --label cyber-r004) &&
    bash scripts/db-restore.sh --verify-only "$archive" &&
    bash scripts/db-restore.sh --into cyber_r004_restored "$archive" &&
    fingerprint cyber_r004_restored >"$run_dir/restored-fingerprint.txt" &&
    diff -u "$run_dir/source-fingerprint.txt" "$run_dir/restored-fingerprint.txt"
)

phase browsers-install install_browsers
browsers=$last_status
phase pilot-stack bash "$pilot/e2e/stack.sh" up
stack=$last_status
if (( stack == 0 )); then
  if (( browsers == 0 )); then phase browser-e2e browser_tests; else
    printf '%s\n' 'browser-e2e BLOCKED (browser installation failed)' | tee -a "$run_dir/status.txt"
  fi
  phase postgres-contracts database_tests
  phase backup-restore backup_restore
else
  printf '%s\n' 'browser-e2e and PostgreSQL BLOCKED (pilot stack did not become ready)' | tee -a "$run_dir/status.txt"
fi
if docker image inspect "$image" >/dev/null 2>&1; then
  phase runtime-pilot sweep "$pilot" pilot 10
  phase runtime-all60 sweep "$full" all60 60
else
  failures=$((failures + 1))
  printf '%s\n' 'runtime-pilot and runtime-all60 BLOCKED (unique Linux image was not built)' | tee -a "$run_dir/status.txt"
fi

printf '\nEvidence: %s\nDocker resources and worktrees for %s were left in place.\n' "$run_dir" "$project"
(( failures == 0 ))
