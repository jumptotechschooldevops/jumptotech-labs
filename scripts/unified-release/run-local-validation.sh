#!/usr/bin/env bash
# Mac-local only. No AWS, production, global settings, stack down or volume deletion.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root=$PWD
mode=${1:-diagnose}
[[ $# -le 1 && $mode =~ ^(diagnose|restore|all)$ ]] || exit 2
out=$(mktemp -d "$HOME/jtt-r016-run.XXXXXX")
echo "Evidence: $out"
if [[ -x "$HOME/.nvm/versions/node/v22.23.2/bin/node" ]]; then
  export PATH="$HOME/.nvm/versions/node/v22.23.2/bin:$PATH"
fi
unset DOCKER_HOST
export DOCKER_CONTEXT=desktop-linux
python3 scripts/unified-release/local-probe.py | tee "$out/host-probes.log"
if [[ $mode == diagnose ]]; then
  {
    hostinfo | awk '/processors are logically available|Primary memory available/'
    df -h "$root"
    docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}'
    docker --context desktop-linux version --format 'Server={{.Server.Version}}'
    docker --context desktop-linux ps --format '{{.Names}} {{.Status}}'
  } 2>&1 | tee "$out/host-inventory.log"
  exit
fi

die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
[[ $(uname -s) == Darwin ]] || die 'run from the Mac terminal'
[[ $(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') == "unix://$HOME/.docker/run/docker.sock" ]] ||
  die 'desktop-linux does not point to the expected local socket'
docker version --format '{{.Server.Version}}' >/dev/null || die 'Docker Desktop daemon not accessible'
[[ $(df -Pk "$root" | awk 'NR==2{print $4}') -ge 1048576 ]] || die 'less than 1 GiB free for evidence and restore'
nonce=$(openssl rand -hex 5)
archive=${JTT_R016_ARCHIVE:-"$HOME/jtt-cyber-r004.kL8x8i/release-005.pYpD5O/backups/jtt-pg-jumptotech_labs-20261227T085512Z-cyber-r004.dump"}
export E2E_PROJECT="jtt-r016-$nonce"

restore_archive() (
  [[ $archive == /* && -f $archive && -f $archive.sha256 ]] || die 'authorized local synthetic archive or sidecar missing'
  (cd "$(dirname "$archive")"; shasum -a 256 -c "$(basename "$archive").sha256")
  docker image inspect postgres:16-alpine >/dev/null || die 'local postgres:16-alpine image required for the isolated restore'
  name="jtt-r016-restore-$nonce"
  if docker volume inspect "$name" >/dev/null 2>&1; then
    die 'refusing to reuse a PostgreSQL volume'
  fi
  container=$(docker run -d --pull=never --name "$name" --network none --label "jtt.release-run=$nonce" \
    --mount "type=volume,source=$name,target=/var/lib/postgresql/data" \
    -e POSTGRES_USER=jtt_fixture -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine \
    -c listen_addresses='')
  # Stop only the disposable container created by this invocation. Keep its volume.
  trap 'docker stop "$container" >/dev/null || true' EXIT
  ready=0
  for ((attempt=0; attempt<45; attempt++)); do
    if docker exec "$container" pg_isready -q -U jtt_fixture >/dev/null 2>&1 &&
       docker exec "$container" sh -c '[ "$(cat "$PGDATA/postmaster.pid" | head -1)" = 1 ]'; then
      ready=1
      break
    fi
    sleep 1
  done
  [[ $ready == 1 ]] || die 'isolated PostgreSQL did not become ready'
  docker exec "$container" createdb -U jtt_fixture jtt_restored
  docker exec -i "$container" pg_restore -U jtt_fixture --no-owner --no-privileges \
    --single-transaction --exit-on-error -d jtt_restored <"$archive"
  docker exec -i "$container" psql -XqAt -v ON_ERROR_STOP=1 -U jtt_fixture -d jtt_restored <<'SQL'
SELECT 'migrations='||count(*) FROM schema_migrations;
SELECT 'progress='||count(*) FROM lab_progress;
SELECT 'completed='||count(*) FROM lab_progress WHERE status='COMPLETED';
SELECT 'attempts='||count(*) FROM lab_attempts;
SELECT 'assignment_books='||count(*) FROM assignment_books;
DO $$
BEGIN
  IF (SELECT count(*) FROM schema_migrations) <> 14
     OR (SELECT count(*) FROM lab_progress) <> 48
     OR NOT EXISTS (SELECT 1 FROM lab_progress WHERE status='COMPLETED')
     OR (SELECT count(*) FROM lab_attempts) <> 48
     OR (SELECT count(*) FROM assignment_books) <> 3
     OR (SELECT count(*) FROM assignment_evidence) <> 15
  THEN RAISE EXCEPTION 'restored archive does not match the recorded synthetic baseline'; END IF;
END $$;
SQL
  echo "PASS: verified restore; retained volume $name"
)

set +e
(set -e; restore_archive) >"$out/restore.log" 2>&1
restore_result=$?
set -e
tail -8 "$out/restore.log"
[[ $mode == all ]] || exit "$restore_result"
[[ $(df -Pk "$root" | awk 'NR==2{print $4}') -ge 12582912 ]] || die 'less than 12 GiB free before container builds'
[[ ! -e e2e/.stack/stack.env ]] || die 'this worktree already has an E2E stack; leave it intact and use a fresh worktree'
[[ -f node_modules/@playwright/test/cli.js ]] || die 'install locked workspace dependencies in this recovery worktree'
[[ -x '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' ]] || die 'installed Google Chrome is required'
export E2E_USE_MAC_CHROME=1 E2E_MOBILE=1 E2E_RELEASE_SAFETY=1 E2E_TF_ROLLOUT_MODE=closed
export E2E_WEB_PORT=${E2E_WEB_PORT:-33716} E2E_API_PORT=${E2E_API_PORT:-34716}
export E2E_TERMINAL_PORT=${E2E_TERMINAL_PORT:-34717} E2E_POSTGRES_PORT=${E2E_POSTGRES_PORT:-55716}
export E2E_OIDC_PORT=${E2E_OIDC_PORT:-39716}
export E2E_BASE_URL="http://127.0.0.1:$E2E_WEB_PORT" E2E_API_URL="http://127.0.0.1:$E2E_API_PORT"
python3 - "$E2E_WEB_PORT" "$E2E_API_PORT" "$E2E_TERMINAL_PORT" "$E2E_POSTGRES_PORT" "$E2E_OIDC_PORT" <<'PYPORT'
import sys
values = sys.argv[1:]
if any(not v.isascii() or not v.isdecimal() or not 1024 <= int(v) <= 65535 for v in values):
    raise SystemExit('Invalid isolated port')
if len({int(v) for v in values}) != len(values):
    raise SystemExit('Isolated ports must be distinct')
PYPORT
[[ -z $(docker ps -aq --filter "label=com.docker.compose.project=$E2E_PROJECT") ]] ||
  die 'the isolated Compose project already exists'
export E2E_RUNTIME_OWNER_ID="$E2E_PROJECT" E2E_LINUX_SANDBOX_IMAGE="jumptotech/lab-linux:$E2E_PROJECT"
export E2E_TF_SOLUTIONS_FILE=${E2E_TF_SOLUTIONS_FILE:-"$HOME/jtt-tf004/_004/private-solutions.json"}
export E2E_TF_IMAGE=${E2E_TF_IMAGE:-jumptotech/lab-terraform:tf004-0c3366da}
export E2E_TF014_IMAGE=${E2E_TF014_IMAGE:-jumptotech/lab-terraform:tf004-0c3366da-tf014}
# Never inherit an arbitrary catalog, rebuild preference or unrelated stack configuration.
unset E2E_LABS_DIR E2E_REBUILD_SANDBOX E2E_TF005

if [[ -r $E2E_TF_SOLUTIONS_FILE ]] &&
   docker image inspect "$E2E_TF_IMAGE" "$E2E_TF014_IMAGE" >/dev/null 2>&1; then
  export E2E_TF005=1
fi
bash e2e/stack.sh up >"$out/stack-start.log" 2>&1 || die "isolated stack did not start; see $out/stack-start.log"
if [[ $restore_result != 0 ]] && grep -q 'local postgres:16-alpine image required' "$out/restore.log"; then
  set +e
  (set -e; restore_archive) >"$out/restore-after-stack.log" 2>&1
  restore_result=$?
  set -e
  tail -8 "$out/restore-after-stack.log"
fi

nginx_config() (
  web=$(docker ps -q --filter "label=com.docker.compose.project=$E2E_PROJECT" --filter label=com.docker.compose.service=web)
  [[ $web =~ ^[[:xdigit:]]{12,64}$ ]] || die 'expected precisely one web container in the isolated project'
  image=$(docker inspect --format '{{.Image}}' "$web")
  mkdir -m 755 "$out/tls"
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=R016-test-CA \
    -keyout "$out/ca.key" -out "$out/ca.pem" >/dev/null 2>&1
  openssl req -new -newkey rsa:2048 -nodes -subj /CN=r016.invalid \
    -keyout "$out/tls/privkey.pem" -out "$out/leaf.csr" >/dev/null 2>&1
  printf '%s\n' 'subjectAltName=DNS:r016.invalid' 'basicConstraints=critical,CA:FALSE' \
    'extendedKeyUsage=serverAuth' >"$out/leaf.ext"
  openssl x509 -req -in "$out/leaf.csr" -CA "$out/ca.pem" -CAkey "$out/ca.key" \
    -set_serial 9016 -days 2 -extfile "$out/leaf.ext" -out "$out/leaf.pem" >/dev/null 2>&1
  cat "$out/leaf.pem" "$out/ca.pem" >"$out/tls/fullchain.pem"
  # Temporary fixture key. The host evidence directory enclosing this mount remains 0700.
  chmod 644 "$out/tls/"*.pem
  docker run --pull=never --name "jtt-r016-nginx-$nonce" --network none \
    --mount "type=bind,source=$root/infrastructure/docker/nginx/web-tls.conf,target=/etc/nginx/conf.d/default.conf,readonly" \
    --mount "type=bind,source=$out/tls,target=/etc/nginx/tls,readonly" \
    -e WEB_TLS=required -e PUBLIC_ORIGIN=https://r016.invalid "$image" nginx -t
)
set +e
(set -e; nginx_config) >"$out/nginx.log" 2>&1
nginx_result=$?
set -e
tail -6 "$out/nginx.log"

browser_closed=0
node node_modules/@playwright/test/cli.js test --config e2e/playwright.config.ts \
  --project chromium --project mobile-chromium --reporter list --output "$out/closed" \
  release-safety.spec.ts platform-005-full-cycle.spec.ts failure-paths.spec.ts \
  >"$out/browser-closed.log" 2>&1 || browser_closed=$?
tail -6 "$out/browser-closed.log"
browser_open=0
if [[ ${E2E_TF005:-0} == 1 ]]; then
  # The manifest is private and belongs to the fresh project; do not rewrite another stack.
  python3 - "$E2E_PROJECT" <<'PY'
import os
from pathlib import Path
import sys
path = Path('e2e/.stack/stack.env')
text = path.read_text()
lines = text.splitlines()
if lines.count('COMPOSE_PROJECT_NAME=' + sys.argv[1]) != 1 or lines.count('E2E_TF_ROLLOUT_MODE=closed') != 1:
    raise SystemExit('wrong stack or rollout mode')
tmp = path.with_name('stack.env.r016')
with tmp.open('x', encoding='utf-8') as stream:
    stream.write(text.replace('E2E_TF_ROLLOUT_MODE=closed\n', 'E2E_TF_ROLLOUT_MODE=open\n'))
os.replace(tmp, path)
PY
  bash e2e/stack.sh service recreate api >"$out/terraform-mode.log" 2>&1 ||
    die "could not switch the isolated API to open mode; see $out/terraform-mode.log"
  node node_modules/@playwright/test/cli.js test --config e2e/playwright.config.ts \
    --project chromium --project mobile-chromium --reporter list --output "$out/open" terraform-release.spec.ts \
    >"$out/browser-terraform.log" 2>&1 || browser_open=$?
  tail -6 "$out/browser-terraform.log"
else
  browser_open=2
  echo 'BLOCKED: 14 Terraform browser scenarios require the existing fixture and both local sandbox images.' |
    tee "$out/browser-terraform.log"
fi
printf 'restore=%s nginx=%s browser_closed=%s browser_terraform=%s\n' \
  "$restore_result" "$nginx_result" "$browser_closed" "$browser_open"
echo "Isolated stack $E2E_PROJECT retained. Evidence: $out"
[[ $restore_result == 0 && $nginx_result == 0 && $browser_closed == 0 && $browser_open == 0 ]]
