#!/bin/bash
set -eu
# Run in a clean environment. Never inherit deployment or database settings.
if [[ "${ASSIGNMENT_CLEAN:-}" != "local-assignment" ]]; then
  exec env -i PATH="$PATH" HOME="$HOME" USER="$USER" ASSIGNMENT_CLEAN=local-assignment /bin/bash "$0" "$@"
fi
cd "$(dirname "$0")/../.."
base=45910
if [[ ${1:-} == --classroom ]]; then
  base=45970
  shift
fi
export WEB_PORT=$((base+1)) API_PORT=$((base+2)) E2E_OIDC_PORT=$((base+3)) POSTGRES_PORT=$((base+4)) OBSERVABILITY_PORT=$((base+5))
for port in "$WEB_PORT" "$API_PORT" "$E2E_OIDC_PORT" "$POSTGRES_PORT" "$OBSERVABILITY_PORT"; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
    echo "Port $port is occupied. No services started." >&2
    exit 1
  fi
done
umask 077
if [[ $# == 1 ]]; then
  dir="$1"
  [[ "$dir" =~ ^/private/tmp/jtt-assign\.[a-zA-Z0-9]{8}$ && -O "$dir" && ! -L "$dir" && -f "$dir/db/PG_VERSION" && -f "$dir/pw" ]] || exit 1
else
  dir=$(mktemp -d /private/tmp/jtt-assign.XXXXXXXX)
fi
export LC_ALL=C HOME="$dir" NODE_ENV=development
export POSTGRES_USER=cert_preview POSTGRES_DB=postgres POSTGRES_HOST=127.0.0.1
if [[ $# == 1 ]]; then
export POSTGRES_PASSWORD=$(cat "$dir/pw")
else
export POSTGRES_PASSWORD=$(openssl rand -hex 32)
printf '%s\n' "$POSTGRES_PASSWORD" > "$dir/pw"
initdb -D "$dir/db" -U "$POSTGRES_USER" --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwfile="$dir/pw" --encoding=UTF8 --locale=C >/dev/null
fi
pg_ctl -D "$dir/db" -l "$dir/postgres.log" -o "-h 127.0.0.1 -p $POSTGRES_PORT -k $dir" -w start
pids=""
cleanup(){
  trap - EXIT INT TERM
  for pid in $pids; do kill "$pid" 2>/dev/null || true; done
  pg_ctl -D "$dir/db" -m fast -w stop
  echo "Stopped preview. Disposable files retained at $dir"
}
trap cleanup EXIT
trap 'exit 0' INT TERM
echo "Private disposable database directory $dir"
export OBSERVABILITY_HOST=127.0.0.1 API_LOOPBACK_ONLY=1
export E2E_LOOPBACK_ONLY=1
export PUBLIC_ORIGIN=http://127.0.0.1:$WEB_PORT VITE_DEV_API_PROXY=http://127.0.0.1:$API_PORT
export ALLOWED_ORIGINS="$PUBLIC_ORIGIN" AUTH_MODE=oidc AUTH_COOKIE_NAME=jtt_assignment_preview
if [[ $base == 45970 ]]; then export AUTH_COOKIE_NAME=jtt_assignment_classroom; fi
export OIDC_ISSUER=http://127.0.0.1:$E2E_OIDC_PORT OIDC_CLIENT_ID=jumptotech-labs-e2e OIDC_AUDIENCE=jumptotech-labs-e2e-api
export OIDC_CLIENT_SECRET=$(openssl rand -hex 32)
export E2E_OIDC_ISSUER="$OIDC_ISSUER" E2E_OIDC_BROWSER_BASE="$OIDC_ISSUER" E2E_OIDC_CLIENT_ID="$OIDC_CLIENT_ID"
export E2E_OIDC_REDIRECT_URI="$PUBLIC_ORIGIN/auth/callback" E2E_OIDC_CLIENT_SECRET="$OIDC_CLIENT_SECRET"
export LAB_LAUNCHES_PAUSED=true LINUX_PROVIDER_ENABLED=false TERRAFORM_PROVIDER_ENABLED=false ANSIBLE_PROVIDER_ENABLED=false CICD_PROVIDER_ENABLED=false DOCKER_TRACK_ENABLED=false
export SANDBOX_CONTAINER_BINARY=/usr/bin/false
export OBSERVABILITY_SCRAPE_TOKEN=$(openssl rand -hex 32) TERMINAL_SESSION_SECRET=$(openssl rand -hex 32) INTERNAL_SERVICE_SECRET=$(openssl rand -hex 32)
node e2e/oidc-provider/server.mjs >"$dir/idp.log" 2>&1 &
pids="$!"
node --import tsx apps/api/src/index.ts >"$dir/api.log" 2>&1 &
api=$!
pids="$pids $api"
for i in {1..50}; do
  if curl -qsf "$VITE_DEV_API_PROXY/health" >/dev/null; then break; fi
  if ! kill -0 "$api" 2>/dev/null; then echo "Check $dir/api.log"; exit 1; fi
  sleep .3
done
curl -qsf "$VITE_DEV_API_PROXY/health" >/dev/null || exit 1
PGPASSWORD="$POSTGRES_PASSWORD" psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $POSTGRES_PORT -U cert_preview -d postgres -v issuer="$OIDC_ISSUER" -v classroom="$base" <<'SQL'
INSERT INTO users(issuer,subject,display_name,role,email)
SELECT :'issuer', name,'E2E '||name,CASE WHEN name LIKE 'coach%' THEN 'INSTRUCTOR' ELSE 'STUDENT' END, name||'@e2e.jumptotech.test'
FROM unnest(ARRAY['coach','coach-two','student-one','student-two','student-three'] || CASE WHEN :'classroom'='45970' THEN ARRAY['student-four','student-five','student-six','student-seven','student-eight','student-nine','student-ten'] ELSE ARRAY[]::text[] END) name ON CONFLICT (issuer,subject) DO NOTHING;
SQL
echo "$PUBLIC_ORIGIN/#/assignments • coach or student-one"
cd apps/web
env -i PATH="$PATH" HOME="$HOME" CERT_LOCAL=1 WEB_PORT="$WEB_PORT" VITE_DEV_TERMINAL_PROXY="$VITE_DEV_API_PROXY" VITE_DEV_API_PROXY="$VITE_DEV_API_PROXY" ../../node_modules/.bin/vite --host 127.0.0.1 &
pids="$pids $!"
wait "$api"
