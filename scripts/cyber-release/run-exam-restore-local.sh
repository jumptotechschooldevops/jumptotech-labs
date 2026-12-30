#!/usr/bin/env bash
# Offline-schema rehearsal on a new Docker Desktop Postgres, synthetic data only.
set -euo pipefail
umask 077
scripts=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
if [[ ${1:-} != --clean-env ]]; then
  exec env -i HOME="$HOME" PATH="$PATH" OPENSSL_BIN="${OPENSSL_BIN:-openssl}" \
    /bin/bash "$scripts/run-exam-restore-local.sh" --clean-env "$@"
fi
shift
if [[ $# -ne 2 ]]; then
  echo 'Usage: run-exam-restore-local.sh RECIPIENT_CERT ENCRYPTED_KEY < KEY_UNLOCK_FILE' >&2
  exit 2
fi
[[ -r "$1" && -r "$2" ]]
cert=$1 key=$2
[[ "$cert" == /* ]] || cert="$PWD/$cert"
[[ "$key" == /* ]] || key="$PWD/$key"
repo=$(git -C "$scripts" rev-parse --show-toplevel)
cd "$repo"
df -h .
export DOCKER_CONTEXT=desktop-linux
[[ $(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') == "unix://$HOME/.docker/run/docker.sock" ]]
docker version --format '{{.Server.Version}}'
docker image inspect postgres:16-alpine >/dev/null
[[ -d node_modules/tsx ]]
if [[ -t 0 ]]; then
  read -rs -p 'Private-key passphrase: ' unlock
  printf '\n'
else
  IFS= read -r unlock
fi
[[ -n "$unlock" ]]

out=$(mktemp -d "$HOME/jtt-cyber-exam007.XXXXXX")
scratch=$(mktemp -d "$out/.scratch.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
token=$("$OPENSSL_BIN" rand -hex 6)
container="jtt-cyber-exam007-$token"
label="jumptotech.io/exam-restore-run=$token"
[[ -z $(docker ps -aq --filter "label=$label") ]]
db_password=$("$OPENSSL_BIN" rand -hex 24)
printf 'POSTGRES_USER=jumptotech\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=cyber_exam_source\n' "$db_password" >"$scratch/db.env"
printf 'Evidence: %s\nDisposable container: %s\n' "$out" "$container"
docker run -d --pull never --name "$container" --label "$label" --security-opt no-new-privileges:true \
  --env-file "$scratch/db.env" -p 127.0.0.1::5432 postgres:16-alpine >"$out/container-id.txt"
port=$(docker port "$container" 5432/tcp)
[[ "$port" =~ ^127\.0\.0\.1:([0-9]+)$ ]]
port=${BASH_REMATCH[1]}
db_url="postgresql://jumptotech:$db_password@127.0.0.1:$port"
TEST_DATABASE_URL="$db_url/cyber_exam_source" node scripts/wait-for-postgres.mjs >"$out/start.log" 2>&1
CYBER_EXAM_DATABASE_URL="$db_url/cyber_exam_source" node --import tsx scripts/cyber-release/exam-fixture.ts seed | tee "$out/exam-source.log"

export JTT_DB_CONTAINER="$container" JTT_DB_USER=jumptotech JTT_DB_NAME=cyber_exam_source
export BACKUP_DIR="$scratch/archives" BACKUP_STATUS_DIR="$out/backup-status" BACKUP_RETENTION_DAYS=0
fingerprint() {
  docker exec -i -u postgres "$container" psql -XqAt -v ON_ERROR_STOP=1 -U jumptotech -d "$1" \
    < scripts/db-restore-drill/fingerprint.sql
}
fingerprint cyber_exam_source >"$out/source-fingerprint.txt"
archive=$(bash scripts/db-backup.sh --label cyber-exam007 2>"$out/backup.log")
bash scripts/cyber-release/backup-cms.sh seal "$archive" "$cert" "$out/cyber-exam.dump.p7m"
( cd "$out" && shasum -a 256 -- cyber-exam.dump.p7m > cyber-exam.dump.p7m.sha256 )
bash scripts/cyber-release/backup-cms.sh open "$out/cyber-exam.dump.p7m" "$cert" "$key" "$scratch/verified.dump" <<<"$unlock"
unset unlock
cmp "$archive" "$scratch/verified.dump"
cp "$archive.sha256" "$scratch/verified.dump.sha256"
bash scripts/db-restore.sh --verify-only "$scratch/verified.dump" >"$out/verify.log" 2>&1
bash scripts/db-restore.sh --into cyber_exam_restored "$scratch/verified.dump" >"$out/restore.log" 2>&1
fingerprint cyber_exam_restored >"$out/restored-fingerprint.txt"
cmp "$out/source-fingerprint.txt" "$out/restored-fingerprint.txt"
CYBER_EXAM_DATABASE_URL="$db_url/cyber_exam_restored" node --import tsx scripts/cyber-release/exam-fixture.ts verify | tee "$out/exam-restored.log"
printf '%s\n' 'Populated exam, encryption and separate restoration: PASS. Synthetic container and its data retained.'
