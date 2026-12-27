#!/usr/bin/env bash
# Retry only the two r017 release-safety cases on the retained local project.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root=$PWD
[[ $# == 1 ]] || { echo 'usage: retry-release-safety.sh /absolute/r017-evidence' >&2; exit 2; }
prior=$1
die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
[[ $prior == "$HOME"/jtt-r017-run.* && -d $prior && ! -L $prior && -O $prior ]] ||
  die 'not an owned r017 evidence directory'
state=$root/e2e/.stack/stack.env
[[ -f $state && ! -L $state && -O $state ]] || die 'retained isolated stack environment not found'
for log in browser-closed.log browser-terraform.log terraform-mode.log; do
  [[ -f "$prior/$log" ]] || die 'previous validation evidence is incomplete'
  if lsof "$prior/$log" >/dev/null 2>&1; then
    die 'previous validation still has an active log writer'
  fi
done
grep -Eq '^[[:space:]]+14 passed([[:space:]]|$)' "$prior/browser-terraform.log" ||
  die 'Terraform validation has not finished with 14 passes'
grep -Eq '^[[:space:]]+2 failed([[:space:]]|$)' "$prior/browser-closed.log" ||
  die 'previous closed-run failure count differs from expected'
grep -Eq '^[[:space:]]+18 passed([[:space:]]|$)' "$prior/browser-closed.log" ||
  die 'previous closed-run success count differs from expected'

if [[ -x "$HOME/.nvm/versions/node/v22.23.2/bin/node" ]]; then
  export PATH="$HOME/.nvm/versions/node/v22.23.2/bin:$PATH"
fi
python3 - "$prior/closed/.last-run.json" "$prior/open/.last-run.json" <<'PY'
import json, sys
from pathlib import Path
closed, opened = (json.loads(Path(path).read_text()) for path in sys.argv[1:])
if closed.get('status') != 'failed' or len(closed.get('failedTests', [])) != 2:
    raise SystemExit('expected two completed failed cases in the closed run')
if opened.get('status') != 'passed' or opened.get('failedTests') != []:
    raise SystemExit('Terraform run is not complete or has failures')
PY

value() { sed -n "s/^$1=//p" "$state"; }
project=$(value COMPOSE_PROJECT_NAME)
[[ $project =~ ^jtt-r016-[a-f0-9]{10}$ ]] || die 'unexpected Compose project'
[[ $(value E2E_TF_ROLLOUT_MODE) == open ]] || die 'expected retained open Terraform test mode'
export DOCKER_CONTEXT=desktop-linux
unset DOCKER_HOST
[[ $(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') == "unix://$HOME/.docker/run/docker.sock" ]] ||
  die 'desktop-linux points somewhere other than the local Docker Desktop socket'
docker version --format '{{.Server.Version}}' >/dev/null ||
  die 'run this command in the normal Mac Terminal with the local Docker Desktop engine'
source_info=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=web)
[[ $source_info =~ ^[[:xdigit:]]{12,64}$ ]] || die 'retained web service is not running'
lock="$root/e2e/.stack/r017-resume.lock"
mkdir "$lock" || die 'another validation holds the project lock'
trap 'rmdir "$lock"' EXIT

out=$(mktemp -d "$HOME/jtt-r018-run.XXXXXX")
echo "Evidence: $out"
export E2E_PROJECT="$project" E2E_RUNTIME_OWNER_ID="$project"
E2E_WEB_PORT=$(value WEB_PORT)
E2E_API_PORT=$(value API_PORT)
E2E_TERMINAL_PORT=$(value TERMINAL_PORT)
E2E_POSTGRES_PORT=$(value POSTGRES_PORT)
E2E_OIDC_PORT=$(value E2E_OIDC_PORT)
export E2E_WEB_PORT E2E_API_PORT E2E_TERMINAL_PORT E2E_POSTGRES_PORT E2E_OIDC_PORT
python3 - "$E2E_WEB_PORT" "$E2E_API_PORT" "$E2E_TERMINAL_PORT" "$E2E_POSTGRES_PORT" "$E2E_OIDC_PORT" <<'PYPORT'
import sys
ports = sys.argv[1:]
if any(not port.isascii() or not port.isdecimal() or not 1024 <= int(port) <= 65535 for port in ports):
    raise SystemExit('invalid local test port')
if len({int(port) for port in ports}) != len(ports):
    raise SystemExit('duplicate local test port')
PYPORT
export E2E_BASE_URL="http://127.0.0.1:$E2E_WEB_PORT" E2E_API_URL="http://127.0.0.1:$E2E_API_PORT"
export E2E_RELEASE_SAFETY=1 E2E_USE_MAC_CHROME=1 E2E_CAPTURE_VIDEO=0 E2E_MOBILE=1
unset E2E_TF005

switch_mode() {
  python3 - "$state" "$project" "$1" "$2" <<'PY'
import os, sys
from pathlib import Path
file, project, original, desired = sys.argv[1:]
path = Path(file)
raw = path.read_text()
lines = raw.splitlines()
value = 'E2E_TF_ROLLOUT_MODE=' + original
if lines.count('COMPOSE_PROJECT_NAME=' + project) != 1 or lines.count(value) != 1:
    raise SystemExit('refusing to change another project or unexpected rollout mode')
tmp = path.with_name('stack.env.r018')
with tmp.open('x', encoding='utf-8') as stream:
    stream.write(raw.replace(value + '\n', 'E2E_TF_ROLLOUT_MODE=' + desired + '\n', 1))
os.replace(tmp, path)
PY
}

idle_api() {
  local api
  api=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=api)
  [[ $api =~ ^[[:xdigit:]]{12,64}$ ]] || return 1
  docker exec "$api" node /app/node_modules/.bin/tsx apps/api/src/operator-cli.ts status --json |
    python3 -c 'import json,sys; d=json.load(sys.stdin); s=d.get("data",{}); sys.exit(not (d.get("ok") is True and s.get("database",{}).get("ok") is True and type(s.get("capacity",{}).get("occupying")) is int and s["capacity"]["occupying"]==0))'
}

changed=0
# shellcheck disable=SC2329
finish() {
  local rc=$?
  trap - EXIT
  if [[ $changed == 1 ]]; then
    if idle_api && switch_mode closed open &&
       bash e2e/stack.sh service recreate api >"$out/restore-open-mode.log" 2>&1; then
      echo 'Restored the isolated API to its previous open test mode.'
    else
      echo 'STOP: could not safely restore the original test mode; inspect the retained project.' >&2
      rc=1
    fi
  fi
  rmdir "$lock"
  exit "$rc"
}
trap finish EXIT

idle_api || die 'the existing project still has active sessions or its status is unavailable'
switch_mode open closed
changed=1
bash e2e/stack.sh service recreate api >"$out/closed-mode.log" 2>&1 ||
  die "could not switch only the isolated API; see $out/closed-mode.log"

mkdir "$out/browser"
cp "$prior/closed/.last-run.json" "$out/browser/.last-run.json"
result=0
node node_modules/@playwright/test/cli.js test --config e2e/playwright.config.ts \
  --project chromium --project mobile-chromium --reporter list --output "$out/browser" \
  --last-failed release-safety.spec.ts >"$out/browser.log" 2>&1 || result=$?
tail -18 "$out/browser.log"
echo "Original browser, TLS and PostgreSQL evidence retained. Retry evidence: $out"
exit "$result"
