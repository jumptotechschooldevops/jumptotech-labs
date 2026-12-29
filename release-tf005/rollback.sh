#!/usr/bin/env bash
# Synthetic data only. Use two local checkouts with dependencies installed.
set -euo pipefail
[[ -z ${DOCKER_HOST:-} && $(docker context inspect --format '{{.Endpoints.docker.Host}}') == unix://* ]]
unset BACKUP_COPY_HOOK
old=${1:?checkout of the baseline required}
test "$(git -C "$old" rev-parse HEAD)" = 0503267b0ea615e8ed63e2fa90dcb85280a2206f
git -C "$old" diff --quiet HEAD --
umask 077
work=$(mktemp -d)
id=
cleanup() {
  if [[ -n $id ]]; then docker rm -fv "$id" >/dev/null; fi
  rm -rf "$work"
}
trap cleanup EXIT
pass=$(openssl rand -hex 24)
printf 'POSTGRES_PASSWORD=%s\n' "$pass" > "$work/env"
id=$(docker run --pull never -d --env-file "$work/env" -e POSTGRES_USER=studentdb -e POSTGRES_DB=training -p 127.0.0.1::5432 postgres:16-alpine)
port=$(docker port "$id" 5432/tcp)
[[ $port =~ ^127\.0\.0\.1:[0-9]+$ ]]
export NODE_ENV=test DATABASE_URL="postgres://studentdb:$pass@$port/training"
TEST_DATABASE_URL="$DATABASE_URL" node scripts/wait-for-postgres.mjs
sql() { docker exec -i "$id" psql -XqAt -v ON_ERROR_STOP=1 -U studentdb training "$@"; }
fingerprint() { sql <scripts/db-restore-drill/fingerprint.sql; }
(cd "$old"; npm run --silent db:migrate)
sql <scripts/db-restore-drill/seed.sql
seed_terraform() {
  [[ $1 =~ ^[0-9,]+$ ]]
sed -n '/^INSERT INTO lab_attempts /,/^ ORDER BY s, l;/p; /^INSERT INTO lab_progress /,/^  FROM lab_attempts;/p' scripts/db-restore-drill/seed.sql |
 sed -e 's/10000000-/20000000-/g' -e "s/'K8S-'/'TF-'/g" -e "s/'kubernetes'/'terraform'/g" -e 's/sess-drill-/sess-tf-/' -e 's/series(1, 6)/series(1, 1)/' -e "s/generate_series(1, 10)/unnest(ARRAY[$1])/" -e "s/FROM lab_attempts;/FROM lab_attempts WHERE track='terraform' AND lab_id NOT IN (SELECT lab_id FROM lab_progress);/" | sql
}
baseline_ids=$(git -C "$old" ls-tree -d --name-only HEAD:labs/terraform | cut -c4-6 | paste -sd, -)
seed_terraform "$baseline_ids"
test "$(sql -c "select count(distinct lab_id) from lab_progress where track='terraform'")" = 13
fingerprint > "$work/before"
npm run --silent db:migrate
fingerprint | diff - "$work/before"
sql -c "update lab_progress set attempt_count=attempt_count+1 where lab_id='TF-001'"
seed_terraform 50
fingerprint > "$work/updated"
if cmp -s "$work/updated" "$work/before"; then exit 1; fi
docker exec "$id" pg_dump -Fc -U studentdb training > "$work/db.dump"
sha256sum "$work/db.dump" > "$work/db.dump.sha256"
bash scripts/terraform-restore-check.sh "$id" "$work/db.dump"
(cd "$old"; npm run --silent db:migrate)
fingerprint | diff - "$work/updated"
test "$(sql -c "select count(*) from lab_progress where lab_id='TF-050'")" = 1
test "$(sql -c "select attempt_count from lab_progress where lab_id='TF-001'")" = 2
sql -c 'select (select count(*) from users), (select count(*) from access_entitlements), count(*) from lab_progress'
echo 'PASS: old to candidate to old, including new progress'
