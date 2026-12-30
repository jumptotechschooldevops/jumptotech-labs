#!/usr/bin/env bash
# Local Cybersecurity runtime acceptance. Use the regular Mac terminal.
set -euo pipefail
umask 077

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
if [[ ${1:-} != --clean-env ]]; then
  exec env -i HOME="$HOME" PATH="$PATH" /bin/bash "$script_dir/run-local.sh" --clean-env "$@"
fi
shift
resume=
case "${1:-}" in
  --help)
    echo "Usage: bash scripts/cyber-release/run-local.sh [--preflight | --resume RELEASE_004_RUN_DIR]"
    echo "Resume rebuilds only sandboxd, API and terminal in the recorded pilot project."
    exit 0 ;;
  --resume)
    [[ $# -eq 2 ]] || exit 2
    resume=$2 ;;
  ''|--preflight) [[ $# -le 1 ]] || exit 2 ;;
  *) echo "Unknown option: $1" >&2; exit 2 ;;
esac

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

token=$(openssl rand -hex 6)
prepare_new_run() {
  run_dir=$(mktemp -d "$HOME/jtt-cyber-r004.XXXXXX")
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
  evidence_dir=$run_dir
}

prepare_resume() {
  run_dir=$(cd "$resume" && pwd -P) || fail "Recorded run directory is unavailable."
  [[ "$run_dir" == "$HOME"/jtt-cyber-r004.* ]] || fail "Expected a RELEASE-004 run directory in $HOME."
  pilot="$run_dir/pilot"
  local record="$run_dir/run.txt" stack_env="$pilot/e2e/.stack/stack.env" base status
  [[ -f "$record" && -f "$stack_env" ]] || fail "Missing recorded project or isolated stack configuration."
  base=f0ffd264983bab08bc7e3c0a6e86555126dc57a6
  [[ $(sed -n 's/^sha=//p' "$record") == "$base" && $(git -C "$pilot" rev-parse HEAD) == "$base" ]] ||
    fail "The recorded pilot must be the RELEASE-004 candidate."
  [[ -z $(git -C "$pilot" status --porcelain --untracked-files=no) ]] ||
    fail "The recorded pilot checkout has tracked edits."
  for status in 'browsers-install PASS' 'runtime-pilot PASS' 'runtime-all60 PASS'; do
    grep -Fxq "$status" "$run_dir/status.txt" || fail "Missing previous result: $status"
  done
  project=$(sed -n 's/^project=//p' "$record")
  [[ "$project" =~ ^jtt-cyber-r004-[0-9a-f]{12}$ ]] || fail "Not an isolated RELEASE-004 project."
  image="jumptotech/lab-linux:$project"
  web=$(sed -n 's/^web=//p' "$record")
  api=$(sed -n 's/^api=//p' "$record")
  terminal=$(sed -n 's/^terminal=//p' "$record")
  db=$(sed -n 's/^postgres=//p' "$record")
  oidc=$(sed -n 's/^oidc=//p' "$record")
  for port in "$web" "$api" "$terminal" "$db" "$oidc"; do
    [[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || fail "Invalid port in the run record."
  done
  for setting in "COMPOSE_PROJECT_NAME=$project" "RUNTIME_OWNER_ID=$project" "WEB_PORT=$web" "API_PORT=$api" \
    "TERMINAL_PORT=$terminal" "POSTGRES_PORT=$db" "E2E_OIDC_PORT=$oidc" "E2E_LABS_DIR=$pilot_catalog"; do
    grep -Fxq "$setting" "$stack_env" || fail "Recorded stack configuration differs: $setting"
  done
  evidence_dir=$(mktemp -d "$run_dir/release-005.XXXXXX")
  printf 'source=%s\nfix=%s\nproject=%s\n' "$base" "$sha" "$project" >"$evidence_dir/run.txt"
}

if [[ -n "$resume" ]]; then prepare_resume; else prepare_new_run; fi
contract_db="cyber_contract_$token"
restored_db="cyber_restored_$token"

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
  if "$@" >"$evidence_dir/$name.log" 2>&1; then
    last_status=0
    printf '%s PASS\n' "$name" | tee -a "$evidence_dir/status.txt"
  else
    last_status=1
    failures=$((failures + 1))
    printf '%s FAIL (see %s.log)\n' "$name" "$name" | tee -a "$evidence_dir/status.txt"
    tail -12 "$evidence_dir/$name.log"
  fi
}

check_browser_counts() {
  node -e '
    const s = require(process.argv[1]).stats;
    console.log(JSON.stringify(s));
    if (s.expected !== 24 || s.unexpected || s.flaky || s.skipped) process.exitCode = 1;
  ' "$evidence_dir/playwright.json"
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
    PLAYWRIGHT_JSON_OUTPUT_FILE="$evidence_dir/playwright.json" node_modules/.bin/playwright test \
      --config e2e/playwright.config.ts --reporter=list,json --output "$evidence_dir/browser-artifacts" \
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
  local_result="$evidence_dir/runtime-$2.json"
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
  docker exec -u postgres "$pg" createdb -U jumptotech "$contract_db" || exit
  export RUN_DB_TESTS=1
  export TEST_DATABASE_URL="postgresql://jumptotech:$password@127.0.0.1:$db/$contract_db"
  # The previous assignment-management subsystem (assignments.ts,
  # assignmentExams.ts, certification-expiry) was deliberately excluded from
  # this clean CYB diff (3abb189d) and its 4 test files never existed here.
  # Real-database coverage against this pilot's postgres now comes from the
  # persistence-integration suites that actually read TEST_DATABASE_URL:
  # student progress/grading (progress-persistence), authentication
  # (auth-persistence), access permissions (access-persistence) and session
  # events (session-events-persistence). "Grading results" for CYB labs live
  # in the same track-agnostic lab_progress/lab_attempts tables this covers.
  npm test --workspace @jumptotech/api -- --no-file-parallelism \
    --reporter=default --reporter=json --outputFile.json="$evidence_dir/database.json" \
    test/progress-persistence-integration.test.ts test/auth-persistence-integration.test.ts \
    test/access-persistence-integration.test.ts test/session-events-persistence-integration.test.ts &&
    check_vitest_counts "$evidence_dir/database.json" 37 &&
  # Instructor-review material gating (cyberMaterials.ts) and the
  # cybersecurity verifier grading grammars don't touch Postgres, but are the
  # applicable existing instructor-review and cybersecurity-grading coverage
  # for this release; run them in the same phase rather than skip them.
  npm test --workspace @jumptotech/api -- --no-file-parallelism \
    --reporter=default --reporter=json --outputFile.json="$evidence_dir/instructor-review.json" \
    test/cyber-materials.test.ts test/cyber-materials-relocation.test.ts &&
    check_vitest_counts "$evidence_dir/instructor-review.json" 14 &&
  npx vitest run --root "$pilot/services/verifier" test/cybersecurity.test.ts \
    --reporter=default --reporter=json --outputFile.json="$evidence_dir/cyber-grading.json" &&
    check_vitest_counts "$evidence_dir/cyber-grading.json" 92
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
  export BACKUP_DIR="$evidence_dir/backups" BACKUP_STATUS_DIR="$evidence_dir/backup-status" BACKUP_RETENTION_DAYS=0
  fingerprint() {
    docker exec -i -u postgres "$pg" psql -XqAt -v ON_ERROR_STOP=1 -U jumptotech -d "$1" \
      < scripts/db-restore-drill/fingerprint.sql
  }
  fingerprint "$JTT_DB_NAME" >"$evidence_dir/source-fingerprint.txt" || exit
  # assignment_books never existed on this branch (the assignment-management
  # subsystem is deliberately excluded, see database_tests above); the
  # real, current tables a CYB lab's progress and grading land in are
  # lab_progress and lab_attempts, and access permissions in
  # access_entitlements. All three must be non-empty before trusting the
  # backup proves anything.
  grep -Eq '^table lab_progress [1-9][0-9]* ' "$evidence_dir/source-fingerprint.txt" &&
    grep -Eq '^table lab_attempts [1-9][0-9]* ' "$evidence_dir/source-fingerprint.txt" &&
    grep -Eq '^table access_entitlements [1-9][0-9]* ' "$evidence_dir/source-fingerprint.txt" ||
    { echo "Pilot database does not yet contain the required synthetic progress, grades and access rows."; exit 1; }
  archive=$(bash scripts/db-backup.sh --label cyber-r004) || exit
  # Negative control: a copy missing its last 64 bytes must be refused before
  # the real archive is ever trusted or restored from.
  truncated="$evidence_dir/truncated.dump"
  head -c $(( $(wc -c <"$archive") - 64 )) "$archive" >"$truncated"
  if bash scripts/db-restore.sh --verify-only --allow-missing-checksum "$truncated" \
      >"$evidence_dir/truncated-verify.log" 2>&1; then
    echo "A truncated backup archive was accepted by --verify-only; recovery coverage cannot be trusted." >&2
    exit 1
  fi
  grep -q 'truncated or corrupt' "$evidence_dir/truncated-verify.log" ||
    { echo "--verify-only refused the truncated archive for the wrong reason:"; cat "$evidence_dir/truncated-verify.log"; exit 1; }
  rm -f "$truncated"
  bash scripts/db-restore.sh --verify-only "$archive" &&
    bash scripts/db-restore.sh --into "$restored_db" "$archive" &&
    fingerprint "$restored_db" >"$evidence_dir/restored-fingerprint.txt" &&
    diff -u "$evidence_dir/source-fingerprint.txt" "$evidence_dir/restored-fingerprint.txt"
)

rebuild_recorded_stack() (
  local service id override="$evidence_dir/permissions-build.json"
  for service in postgres oidc; do
    id=$(container_for "$service") || return
    [[ $(docker inspect -f '{{.State.Health.Status}}' "$id") == healthy ]] ||
      { echo "Recorded $service must already be healthy; it was left untouched." >&2; return 1; }
  done
  node - "$repo" >"$override" <<'JS' || return
const services = Object.fromEntries(['sandboxd', 'api', 'terminal'].map(service => [
  service, { build: { context: process.argv[2], dockerfile: `infrastructure/docker/${service}.Dockerfile` } },
]));
console.log(JSON.stringify({ services }));
JS
  recorded_compose() {
    docker compose --project-name "$project" --project-directory "$pilot" \
      --env-file "$pilot/e2e/.stack/stack.env" -f "$pilot/docker-compose.yml" \
      -f "$pilot/docker-compose.runtime.yml" -f "$pilot/e2e/docker-compose.e2e.yml" -f "$override" "$@"
  }
  for service in sandboxd api terminal; do
    recorded_compose build "$service" || return
  done
  recorded_compose up -d --no-deps --no-build --wait --wait-timeout 360 sandboxd || return
  id=$(container_for sandboxd) || return
  [[ $(docker inspect -f '{{.State.Health.Status}}' "$id") == healthy ]] || return 1
  docker exec --user node "$id" node /usr/local/lib/jtt-check-runtime-entrypoint.cjs \
    /app/services/sandboxd/src/index.ts || return
  echo "sandboxd healthy; entrypoint access confirmed as node."
  recorded_compose up -d --no-deps --no-build --wait --wait-timeout 360 api terminal || return
  recorded_compose start web || return
  bash "$pilot/e2e/stack.sh" wait
)

if [[ -n "$resume" ]]; then
  phase rebuild-affected rebuild_recorded_stack
  if (( last_status == 0 )); then
    phase browser-e2e browser_tests
    phase postgres-contracts database_tests
    phase backup-restore backup_restore
  else
    printf '%s\n' 'browser-e2e, PostgreSQL and backup/restore BLOCKED on stack health' | tee -a "$evidence_dir/status.txt"
  fi
  printf '\nEvidence: %s\nRecorded project and its volumes were left in place.\n' "$evidence_dir"
  exit "$(( failures != 0 ))"
fi

phase browsers-install install_browsers
browsers=$last_status
phase pilot-stack bash "$pilot/e2e/stack.sh" up
stack=$last_status
if (( stack == 0 )); then
  if (( browsers == 0 )); then phase browser-e2e browser_tests; else
    printf '%s\n' 'browser-e2e BLOCKED (browser installation failed)' | tee -a "$evidence_dir/status.txt"
  fi
  phase postgres-contracts database_tests
  phase backup-restore backup_restore
else
  printf '%s\n' 'browser-e2e and PostgreSQL BLOCKED (pilot stack did not become ready)' | tee -a "$evidence_dir/status.txt"
fi
if docker image inspect "$image" >/dev/null 2>&1; then
  phase runtime-pilot sweep "$pilot" pilot 10
  phase runtime-all60 sweep "$full" all60 60
else
  failures=$((failures + 1))
  printf '%s\n' 'runtime-pilot and runtime-all60 BLOCKED (unique Linux image was not built)' | tee -a "$evidence_dir/status.txt"
fi

printf '\nEvidence: %s\nDocker resources and worktrees for %s were left in place.\n' "$evidence_dir" "$project"
(( failures == 0 ))
