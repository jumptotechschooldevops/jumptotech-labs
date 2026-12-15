#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Prove the most recent off-host (S3) backup actually restores — not just
# that it uploaded. scripts/backup-copy-hook-s3.sh only confirms the bytes
# arrived at the right size; this script downloads them back and feeds them
# through the real scripts/db-restore.sh --into s3_recovery_check against a disposable
# PostgreSQL server, the same way scripts/db-restore-drill.sh proves the
# *local* backup/restore round trip — this is the off-host half of that
# proof, deliberately kept separate rather than folded into the drill, since
# it needs AWS credentials and the drill must stay hermetic (CI runs it with
# none).
#
#   BACKUP_S3_BUCKET=jtt-private-beta-backups-<account-id> scripts/restore-validate-s3.sh
#   scripts/restore-validate-s3.sh --key postgres/jumptotech_labs-2026-12-12T...dump   # a specific object
#
# Downloads (archive + .sha256 sidecar), verifies the sidecar matches the
# download, starts one disposable postgres:16-alpine container, runs the
# real db-restore.sh --into s3_recovery_check against it, tears everything down.
# Changes nothing in S3 and nothing in any running stack.
# ---------------------------------------------------------------------------
set -Eeuo pipefail
set +x
umask 077

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/db-lib.sh
source "$REPO_ROOT/scripts/db-lib.sh"
export JTT_LOG_TAG=restore-validate-s3

: "${BACKUP_S3_BUCKET:?set BACKUP_S3_BUCKET to the backup bucket name}"
prefix=${BACKUP_S3_PREFIX:-postgres}
explicit_key=""
if [ "${1-}" = "--key" ]; then
  explicit_key=${2:?--key needs a value}
fi

jtt_require_command aws
jtt_require_command jq
jtt_require_command docker

WORK=$(mktemp -d "${TMPDIR:-/tmp}/jtt-restore-validate-s3.XXXXXX")
CONTAINER="jtt-restore-validate-s3-$$-$RANDOM"
CONTAINER_ID=""
cleanup() {
  local status=$?
  if [ -n "$CONTAINER_ID" ]; then
    if ! docker rm -fv "$CONTAINER_ID" >/dev/null 2>&1; then
      echo "ERROR: disposable container cleanup failed" >&2
      status=1
    fi
  fi
  rm -rf "$WORK"
  exit "$status"
}
trap cleanup EXIT

if [ -n "$explicit_key" ]; then
  key="$explicit_key"
else
  jtt_log "finding the newest object under s3://${BACKUP_S3_BUCKET}/${prefix}/"
  key=$(aws s3api list-objects-v2 --bucket "$BACKUP_S3_BUCKET" --prefix "${prefix}/" \
          --output json | jq -r '
          [.Contents[]? | select(.Key | endswith(".dump"))]
          | sort_by(.LastModified)
          | last
          | .Key // empty
        ')
  [[ -n "$key" && "$key" != "None" && "$key" != *.sha256 ]] || jtt_die "no backup archive found under s3://${BACKUP_S3_BUCKET}/${prefix}/"
fi
[[ "$key" == *.dump ]] || jtt_die "expected a .dump archive"
sidecar_key="${key}.sha256"
archive_name=$(basename "$key")

jtt_log "downloading s3://${BACKUP_S3_BUCKET}/${key}"
aws s3 cp "s3://${BACKUP_S3_BUCKET}/${key}" "$WORK/$archive_name" --only-show-errors
aws s3 cp "s3://${BACKUP_S3_BUCKET}/${sidecar_key}" "$WORK/$archive_name.sha256" --only-show-errors

jtt_log "verifying the downloaded archive against its sidecar"
expected=$(cut -d' ' -f1 "$WORK/$archive_name.sha256")
actual=$(jtt_sha256_file "$WORK/$archive_name")
[ "$expected" = "$actual" ] || jtt_die "downloaded archive does not match its sha256 sidecar — do not trust this copy"
jtt_log "sha256 matches: $actual"

jtt_log "starting a disposable postgres:16-alpine to restore into"
password=$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')
printf "POSTGRES_PASSWORD=%s\n" "$password" > "$WORK/postgres.env"
unset password
CONTAINER_ID=$(docker create --pull never --name "$CONTAINER" \
  --network none --memory 1g --cpus 1 \
  --security-opt no-new-privileges:true \
  -e POSTGRES_USER=jumptotech \
  --env-file "$WORK/postgres.env" \
  -e POSTGRES_DB=jumptotech_labs \
  -e POSTGRES_INITDB_ARGS='--encoding=UTF8 --locale=C' \
  postgres:16-alpine)

docker start "$CONTAINER_ID" >/dev/null

JTT_DB_CONTAINER="$CONTAINER_ID"
export JTT_DB_CONTAINER
export JTT_DB_NAME=jumptotech_labs
export JTT_DB_USER=jumptotech

jtt_log "running the real db-restore.sh --into s3_recovery_check against it"
if "$REPO_ROOT/scripts/db-restore.sh" --into s3_recovery_check "$WORK/$archive_name"; then
  echo
  docker rm -fv "$CONTAINER_ID" >/dev/null
  CONTAINER_ID=""
  echo "RESULT: PASS — s3://${BACKUP_S3_BUCKET}/${key} downloads intact and restores cleanly."
  exit 0
else
  echo
  echo "RESULT: FAIL — the off-host copy did not verify. Investigate before trusting this backup."
  exit 1
fi
