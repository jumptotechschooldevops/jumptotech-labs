#!/usr/bin/env bash
# Resume only the explicitly retained local r016 project, without restoring PostgreSQL again.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root=$PWD
[[ $# == 1 ]] || { echo 'usage: resume-local-validation.sh /absolute/r016-evidence' >&2; exit 2; }
prior=$1
die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
[[ $prior == "$HOME"/jtt-r016-run.* && -d $prior && ! -L $prior && -O $prior ]] ||
  die 'not an owned r016 evidence directory'
state=$root/e2e/.stack/stack.env
[[ -f $state && ! -L $state && -O $state ]] || die 'retained isolated stack environment not found'
project=$(sed -n 's/^COMPOSE_PROJECT_NAME=//p' "$state")
[[ $project =~ ^jtt-r016-([a-f0-9]{10})$ ]] || die 'not the r016 test project'
original_nonce=${BASH_REMATCH[1]}
grep -Fxq "PASS: verified restore; retained volume jtt-r016-restore-$original_nonce" "$prior/restore.log" ||
  die 'restore evidence does not belong to the retained project'
for log in browser-closed.log browser-terraform.log terraform-mode.log; do
  if [[ -f "$prior/$log" ]] && lsof "$prior/$log" >/dev/null 2>&1; then
    die 'the original validation still has an active log writer'
  fi
done
[[ -f "$prior/closed/.last-run.json" && -f "$prior/browser-terraform.log" ]] ||
  die 'wait for the previous Terminal invocation to finish before resuming'
key="$prior/tls/privkey.pem"
[[ -f $key && ! -L $key && -O $key ]] || die 'not the owned synthetic validation key'
chmod 600 "$key"
stat -f 'Synthetic host key: mode %Lp uid %u gid %g' "$key"

export DOCKER_CONTEXT=desktop-linux
unset DOCKER_HOST
[[ $(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') == "unix://$HOME/.docker/run/docker.sock" ]] ||
  die 'desktop-linux points somewhere other than the local Docker Desktop socket'
docker version --format '{{.Server.Version}}' >/dev/null ||
  die 'run this command in the normal Mac Terminal with the local Docker Desktop engine'
lock="$root/e2e/.stack/r017-resume.lock"
mkdir "$lock" || die 'another resume holds the project lock'
trap 'rmdir "$lock"' EXIT
out=$(mktemp -d "$HOME/jtt-r017-run.XXXXXX")
nonce=$(openssl rand -hex 5)
echo "Evidence: $out"
if [[ -x "$HOME/.nvm/versions/node/v22.23.2/bin/node" ]]; then
  export PATH="$HOME/.nvm/versions/node/v22.23.2/bin:$PATH"
fi
[[ -f node_modules/@playwright/test/cli.js ]] || die 'local Playwright workspace dependencies are missing'
[[ -x '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' ]] || die 'local Google Chrome is missing'

python3 scripts/unified-release/local-probe.py >"$out/local-probes.log"
if ipc=$(ipcs -m 2>"$out/ipcs-status.log"); then
  awk '$1=="m" {n++} END {print "Visible SysV segments:", n+0}' <<<"$ipc" >>"$out/ipcs-status.log"
else
  echo 'BLOCKED: could not enumerate SysV segments' >>"$out/ipcs-status.log"
fi

value() { sed -n "s/^$1=//p" "$state"; }
export E2E_PROJECT="$project" E2E_RUNTIME_OWNER_ID="$project"
E2E_WEB_PORT=$(value WEB_PORT)
E2E_API_PORT=$(value API_PORT)
E2E_TERMINAL_PORT=$(value TERMINAL_PORT)
E2E_POSTGRES_PORT=$(value POSTGRES_PORT)
E2E_OIDC_PORT=$(value E2E_OIDC_PORT)
export E2E_WEB_PORT E2E_API_PORT E2E_TERMINAL_PORT E2E_POSTGRES_PORT E2E_OIDC_PORT
python3 - "$E2E_WEB_PORT" "$E2E_API_PORT" "$E2E_TERMINAL_PORT" "$E2E_POSTGRES_PORT" "$E2E_OIDC_PORT" <<'PY'
import sys
values = sys.argv[1:]
if any(not x.isascii() or not x.isdecimal() or not 1024 <= int(x) <= 65535 for x in values):
    raise SystemExit('invalid isolated stack port')
if len(set(values)) != len(values):
    raise SystemExit('duplicate isolated stack port')
PY
export E2E_BASE_URL="http://127.0.0.1:$E2E_WEB_PORT" E2E_API_URL="http://127.0.0.1:$E2E_API_PORT"
export E2E_RELEASE_SAFETY=1 E2E_USE_MAC_CHROME=1 E2E_CAPTURE_VIDEO=0 E2E_MOBILE=1
export E2E_TF_SOLUTIONS_FILE=${E2E_TF_SOLUTIONS_FILE:-"$HOME/jtt-tf004/_004/private-solutions.json"}
web=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=web)
[[ $web =~ ^[[:xdigit:]]{12,64}$ ]] || die 'expected exactly one running web container in the retained project'
image=$(docker inspect --format '{{.Image}}' "$web")
curl -qfsS --max-time 8 "$E2E_BASE_URL/" -o /dev/null ||
  die 'retained web service is not reachable over the approved local port'
nginx_result=0
bash scripts/unified-release/test-local-nginx.sh "$root" "$image" "$prior/tls" "jtt-r017-nginx-$nonce" \
  >"$out/nginx.log" 2>&1 || nginx_result=$?
tail -9 "$out/nginx.log"

set_test_mode() {
  python3 - "$state" "$project" "$@" <<'PY'
import os, re, sys
from pathlib import Path
file = Path(sys.argv[1])
project, mode, *images = sys.argv[2:]
lines = file.read_text().splitlines()
if lines.count('COMPOSE_PROJECT_NAME=' + project) != 1:
    raise SystemExit('refusing to touch another stack env')
items = {'E2E_TF_ROLLOUT_MODE': mode}
if images:
    if len(images) != 2 or any(not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._:/@-]+', image) for image in images):
        raise SystemExit('unsafe local Terraform image reference')
    items.update(E2E_TF_ENABLED='true', E2E_TF_IMAGE=images[0], E2E_TF014_IMAGE=images[1])
lines = [line for line in lines if line.partition('=')[0] not in items]
lines.extend(key + '=' + value for key, value in items.items())
tmp = file.with_name(file.name + '.r017')
with tmp.open('x', encoding='utf-8') as stream:
    stream.write('\n'.join(lines) + '\n')
os.replace(tmp, file)
PY
  bash e2e/stack.sh service recreate api
}

closed_result=0
unset E2E_TF005
if [[ $(value E2E_TF_ROLLOUT_MODE) != closed ]]; then
  set_test_mode closed >"$out/closed-mode.log" 2>&1 || die "could not restore closed test mode; see $out/closed-mode.log"
fi
mkdir "$out/closed"
cp "$prior/closed/.last-run.json" "$out/closed/.last-run.json"
node node_modules/@playwright/test/cli.js test --config e2e/playwright.config.ts \
  --project chromium --project mobile-chromium --reporter list --output "$out/closed" --last-failed \
  release-safety.spec.ts platform-005-full-cycle.spec.ts failure-paths.spec.ts \
  >"$out/browser-closed.log" 2>&1 || closed_result=$?
tail -7 "$out/browser-closed.log"

test_image() {
  local profile=$1 expected=$2 config=$3 id arch name
  for id in "$expected" "$config"; do
    arch=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$id" 2>/dev/null) || continue
    if [[ $arch == linux/amd64 ]]; then
      printf '%s\n' "$id"
      return 0
    fi
  done
  name="jumptotech/r017-$profile:$nonce"
  [[ -r /private/tmp/tf022/$profile.tar ]] || return 1
  if docker image inspect "$name" >/dev/null 2>&1; then return 1; fi
  python3 scripts/unified-release/retag-test-oci.py "/private/tmp/tf022/$profile.tar" "$expected" "$name" |
    docker image load >>"$out/local-image-import.log" 2>&1 || return 1
  id=$(docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' "$name") || return 1
  [[ $id == "$expected linux/amd64" || $id == "$config linux/amd64" ]] || return 1
  printf '%s\n' "$name"
}

open_result=2
if [[ -r $E2E_TF_SOLUTIONS_FILE ]] &&
  standard=$(test_image standard sha256:93b91012bf0524428a07d0dd2d1eedba5459e2f15c6f8f5bd76c1caa26038374 sha256:6539a9717d9a86157d186c12d0e6d3699d130517f99475e3dcc433e950083378) &&
  tf014=$(test_image tf014 sha256:78a2452cfafabd8a54486d84fe08c6a43f76747a382bcba36f5ddc285647cfb3 sha256:47de60cad0aedc6ee191fd310e3584906cec77723125f27c0f0cefd0569c95fa); then
  set_test_mode open "$standard" "$tf014" >"$out/terraform-mode.log" 2>&1 ||
    die "could not enable Terraform in the retained isolated API; see $out/terraform-mode.log"
  export E2E_TF005=1
  open_result=0
  node node_modules/@playwright/test/cli.js test --config e2e/playwright.config.ts \
    --project chromium --project mobile-chromium --reporter list --output "$out/open" terraform-release.spec.ts \
    >"$out/browser-terraform.log" 2>&1 || open_result=$?
  tail -7 "$out/browser-terraform.log"
else
  echo 'BLOCKED: 14 Terraform cases require the existing fixture and local sandbox images.' | tee "$out/browser-terraform.log"
fi
printf 'restore=reused nginx=%s closed_retry=%s terraform=%s\n' "$nginx_result" "$closed_result" "$open_result"
echo "Project $project and original evidence retained. New evidence: $out"
[[ $nginx_result == 0 && $closed_result == 0 && $open_result == 0 ]]
