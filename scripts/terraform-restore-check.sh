#!/usr/bin/env bash
# During the write freeze, compare a fresh backup to its source. The only
# database we restore into belongs to our own networkless disposable container.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
source_id=${1:?source postgres container ID required}
archive=${2:?absolute archive path required}
[[ $source_id =~ ^[a-f0-9]{64}$ && $archive == /* && -f $archive && -f $archive.sha256 ]]
image=$(docker inspect --format '{{.Image}}' "$source_id")
role=$(docker exec "$source_id" printenv POSTGRES_USER)
db=$(docker exec "$source_id" printenv POSTGRES_DB)
[[ $image =~ ^sha256:[a-f0-9]{64}$ && $role =~ ^[a-z_][a-z0-9_]*$ && $db =~ ^[a-z_][a-z0-9_]*$ ]]
fingerprint() {
  docker exec -i -u postgres -e PGOPTIONS='-c default_transaction_read_only=on' "$1" \
    psql -XqAt -v ON_ERROR_STOP=1 -U "$role" -d "$2" \
    <scripts/db-restore-drill/fingerprint.sql | sha256sum
}
before=$(fingerprint "$source_id" "$db")
work=$(mktemp -d)
target=''
cleanup() {
  if [[ -n $target ]]; then docker rm -fv "$target" >/dev/null || echo "Check leftover drill container $target" >&2; fi
  rm -f "$work/password"
  rmdir "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
printf 'POSTGRES_PASSWORD=%s\n' "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')" >"$work/password"
target=$(docker run --pull=never --network none --security-opt no-new-privileges:true \
  --memory=1g --pids-limit=128 -d --env-file "$work/password" \
  -e POSTGRES_USER="$role" -e POSTGRES_DB=tf003_empty \
  -e POSTGRES_INITDB_ARGS='--encoding=UTF8 --locale=C' "$image")
[[ $target != "$source_id" ]]
# The temporary initdb postmaster listens only on Unix sockets.
for ((i=0; i<90; i++)); do
  if docker exec "$target" pg_isready -h 127.0.0.1 -U "$role" -d tf003_empty >/dev/null; then break; fi
  sleep 1
done
(( i < 90 ))
unset JTT_DB_NAME JTT_DB_USER
JTT_DB_CONTAINER="$target" scripts/db-restore.sh --into tf003_restored "$archive"
restored=$(fingerprint "$target" tf003_restored)
after=$(fingerprint "$source_id" "$db")
if ! [[ $before == "$restored" && $after == "$restored" ]]; then
  echo 'STOP: source changed or isolated restore differs from source' >&2
  exit 1
fi
docker rm -fv "$target" >/dev/null
target=''
echo 'PASS: isolated restore matches both source fingerprints'
