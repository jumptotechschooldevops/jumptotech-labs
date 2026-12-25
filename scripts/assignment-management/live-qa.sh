#!/bin/bash
# macOS only. Start a private stack using the installed local Docker Desktop image.
set -euo pipefail
if [[ ${JTT_QA_CLEAN:-} != 004 ]]; then
  exec env -i PATH="$PATH" HOME="$HOME" USER="$USER" JTT_QA_CLEAN=004 /bin/bash "$0" "$@"
fi
cd "$(dirname "$0")/../.."
base=45930
export TERRAFORM_PROVIDER_ENABLED=false
apiRoot=$PWD
if [[ ${1:-} == --cyber ]]; then
 base=45960
 apiRoot=$(bash scripts/assignment-management/cyber-snapshot.sh)
 echo "Pinned API and lab snapshot $apiRoot"
elif [[ ${1:-} == --cross-track ]]; then
 base=45940
 export TERRAFORM_PROVIDER_ENABLED=true TERRAFORM_SANDBOX_IMAGE=jumptotech/lab-terraform:latest
fi
for port in $(seq $((base+1)) $((base+7)));do
 if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null;then echo "Occupied: $port";exit 1;fi
done
export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"
export SANDBOX_RUNTIME_HOST="$DOCKER_HOST" LINUX_SANDBOX_IMAGE=jumptotech/lab-linux:latest
umask 077
dir=$(mktemp -d /private/tmp/jtt-live004.XXXXXXXX)
echo "Private QA directory $dir"
export LC_ALL=C HOME="$dir" NODE_ENV=development
export RUNTIME_OWNER_ID="assignment004-$(openssl rand -hex 8)"
printf '%s\n' "$RUNTIME_OWNER_ID" > "$dir/owner"
docker image inspect "$LINUX_SANDBOX_IMAGE" --format '{{.Id}} {{.Architecture}}'
if [[ $TERRAFORM_PROVIDER_ENABLED == true ]]; then
 docker image inspect "$TERRAFORM_SANDBOX_IMAGE" --format '{{.Id}} {{.Architecture}}'
fi
export POSTGRES_USER=qa004 POSTGRES_DB=postgres POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=$((base+4))
export POSTGRES_PASSWORD=$(openssl rand -hex 32)
printf '%s\n' "$POSTGRES_PASSWORD" > "$dir/pw"
initdb -D "$dir/db" -U "$POSTGRES_USER" --auth=scram-sha-256 --pwfile="$dir/pw" --encoding=UTF8 --locale=C >/dev/null
pg_ctl -D "$dir/db" -l "$dir/db.log" -o "-h 127.0.0.1 -p $((base+4)) -k $dir" -w start
pids=""
cleanup(){
 trap - EXIT INT TERM
 for pid in $pids;do kill "$pid" 2>/dev/null || true;done
 wait || true
 pg_ctl -D "$dir/db" -m fast -w stop
 docker ps -a --filter "label=jumptotech.io/runtime-owner=$RUNTIME_OWNER_ID" --format 'Remaining QA sandbox {{.Names}}'
}
trap cleanup EXIT
trap 'exit 0' INT TERM
export OBSERVABILITY_HOST=127.0.0.1 OBSERVABILITY_PORT=$((base+5)) API_LOOPBACK_ONLY=1
export API_PORT=$((base+2)) E2E_OIDC_PORT=$((base+3)) E2E_LOOPBACK_ONLY=1
export PUBLIC_ORIGIN=http://127.0.0.1:$((base+1))
export ALLOWED_ORIGINS="$PUBLIC_ORIGIN" AUTH_MODE=oidc AUTH_COOKIE_NAME=jtt_qa$base
export OIDC_ISSUER=http://127.0.0.1:$((base+3)) OIDC_CLIENT_ID=jumptotech-labs-e2e OIDC_AUDIENCE=jumptotech-labs-e2e-api
export OIDC_CLIENT_SECRET=$(openssl rand -hex 32)
export E2E_OIDC_ISSUER="$OIDC_ISSUER" E2E_OIDC_BROWSER_BASE="$OIDC_ISSUER" E2E_OIDC_CLIENT_ID="$OIDC_CLIENT_ID"
export E2E_OIDC_REDIRECT_URI="$PUBLIC_ORIGIN/auth/callback" E2E_OIDC_CLIENT_SECRET="$OIDC_CLIENT_SECRET"
export KUBECONFIG="$PWD/e2e/fixtures/kubeconfig-unavailable.yaml"
export MAX_ACTIVE_SESSIONS=2 MAX_ACTIVE_SESSIONS_PER_STUDENT=1
export LAB_LAUNCHES_PAUSED=false LINUX_PROVIDER_ENABLED=true ANSIBLE_PROVIDER_ENABLED=false CICD_PROVIDER_ENABLED=false DOCKER_TRACK_ENABLED=false
export SANDBOX_CONTAINER_BINARY="$(command -v docker)"
export OBSERVABILITY_SCRAPE_TOKEN=$(openssl rand -hex 32) TERMINAL_SESSION_SECRET=$(openssl rand -hex 32) INTERNAL_SERVICE_SECRET=$(openssl rand -hex 32)
node e2e/oidc-provider/server.mjs >"$dir/idp.log" 2>&1 &
pids="$!"
node --import tsx "$apiRoot/apps/api/src/index.ts" >"$dir/api.log" 2>&1 &
api=$!
pids="$pids $api"
for i in {1..70}; do
 if curl -qsf http://127.0.0.1:$((base+2))/health >/dev/null; then break; fi
 if ! kill -0 "$api" 2>/dev/null; then echo "Check $dir/api.log"; exit 1; fi
 sleep .3
done
curl -qsf http://127.0.0.1:$((base+2))/health >/dev/null
# Provision only the synthetic local identities. All progress comes through HTTP.
PGPASSWORD="$POSTGRES_PASSWORD" psql -X -v issuer="$OIDC_ISSUER" -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $((base+4)) -U qa004 -d postgres <<'SQL'
INSERT INTO users(issuer,subject,display_name,role)
SELECT :'issuer',name,'E2E '||name,CASE WHEN name LIKE 'coach%' THEN 'INSTRUCTOR' ELSE 'STUDENT' END
FROM unnest(ARRAY['coach','coach-two','student-one','student-two']) name;
SQL
# The normal terminal entry point binds all interfaces. Restrict the QA copy to loopback.
mkdir -p "$dir/terminal/node_modules" "$dir/work"
cp -R services/terminal/src services/terminal/package.json "$dir/terminal/"
sed -i '' "s/server.listen(config.port, '0.0.0.0'/server.listen(config.port, '127.0.0.1'/" "$dir/terminal/src/index.ts"
grep -q "server.listen(config.port, '127.0.0.1'" "$dir/terminal/src/index.ts"
ln -s "$PWD/node_modules" "$dir/node_modules"
cp -R node_modules/node-pty "$dir/terminal/node_modules/"
chmod u+x "$dir/terminal/node_modules/node-pty/prebuilds/darwin-$(node -p 'process.arch')/spawn-helper"
env -i PATH="$PATH" HOME="$HOME" NODE_ENV=development DOCKER_HOST="$DOCKER_HOST" SANDBOX_CONTAINER_BINARY="$SANDBOX_CONTAINER_BINARY" \
  TERMINAL_PORT=$((base+6)) TERMINAL_WORKDIR="$dir/work" TERMINAL_CREDENTIALS_DIR="$dir/credentials" \
  TERMINAL_SESSION_SECRET="$TERMINAL_SESSION_SECRET" INTERNAL_SERVICE_SECRET="$INTERNAL_SERVICE_SECRET" \
  API_INTERNAL_URL=http://127.0.0.1:$((base+2)) ALLOWED_ORIGINS="$PUBLIC_ORIGIN" OBSERVABILITY_PORT=$((base+7)) OBSERVABILITY_HOST=127.0.0.1 \
  OBSERVABILITY_SCRAPE_TOKEN="$(openssl rand -hex 32)" node --import tsx "$dir/terminal/src/index.ts" >"$dir/term.log" 2>&1 &
term=$!
pids="$pids $term"
cd apps/web
env -i PATH="$PATH" HOME="$HOME" CERT_LOCAL=1 WEB_PORT=$((base+1)) VITE_DEV_TERMINAL_PROXY=http://127.0.0.1:$((base+6)) VITE_DEV_API_PROXY=http://127.0.0.1:$((base+2)) \
 node --input-type=module -e "import { createServer } from 'vite'; const s=await createServer({server:{host:'127.0.0.1'},cacheDir:process.env.HOME+'/vite'});await s.listen()" >"$dir/vite.log" 2>&1 &
pids="$pids $!"
for i in {1..50};do
 if curl -qsf http://127.0.0.1:$((base+1))/ >/dev/null && lsof -nP -a -p "$term" -iTCP:$((base+6)) -sTCP:LISTEN >/dev/null; then
 echo "QA ready on $PUBLIC_ORIGIN/#/assignments"
 wait "$api";exit 0
 fi
 sleep .4
done
echo "QA startup failed. Inspect logs in $dir"
exit 1
