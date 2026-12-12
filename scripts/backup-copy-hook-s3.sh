#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# BACKUP_COPY_HOOK implementation for S3 (docs/runbooks/postgres-backup-restore.md
# §BACKUP_COPY_HOOK, D7 decided 2026-12-12). scripts/db-backup.sh calls this
# with exactly two arguments — the archive and its .sha256 sidecar — and
# fails the whole backup run if it exits non-zero. Nothing here deletes a
# local file: a failed off-host copy still leaves the archive in BACKUP_DIR,
# by db-backup.sh's own design, not this script's.
#
#   BACKUP_COPY_HOOK=/path/to/scripts/backup-copy-hook-s3.sh
#   BACKUP_S3_BUCKET=jtt-private-beta-backups-<account-id>   (required)
#   BACKUP_S3_PREFIX=postgres                                 (default: postgres)
#   AWS_REGION / AWS_PROFILE etc. — ordinary AWS CLI environment, not
#     anything this script invents. On the beta host, the EC2 instance role
#     in infrastructure/aws/iam.tf supplies credentials; nothing is read
#     from a committed file.
#
# What it proves, and what it does not:
#   - uploads both files with server-side encryption and confirms the
#     object landed with the right size (`aws s3api head-object`)
#   - does NOT by itself prove the archive restores cleanly — that is
#     `scripts/db-restore-drill.sh` / `make db-restore-drill`, run
#     separately and regularly, against a copy pulled back from S3
#     (see scripts/restore-validate-s3.sh)
# ---------------------------------------------------------------------------
set -euo pipefail

archive=${1:?usage: $0 <archive-file> <sha256-sidecar-file>}
sidecar=${2:?usage: $0 <archive-file> <sha256-sidecar-file>}

: "${BACKUP_S3_BUCKET:?set BACKUP_S3_BUCKET to the backup bucket name (infrastructure/aws/s3.tf output bucket_name)}"
prefix=${BACKUP_S3_PREFIX:-postgres}

log() { printf '%s backup-copy-hook-s3: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

command -v aws >/dev/null 2>&1 || { log "ERROR: aws CLI is required but is not on PATH"; exit 1; }

[ -f "$archive" ] || { log "ERROR: archive not found: $archive"; exit 1; }
[ -f "$sidecar" ] || { log "ERROR: sidecar not found: $sidecar"; exit 1; }

archive_name=$(basename "$archive")
sidecar_name=$(basename "$sidecar")
key="${prefix}/${archive_name}"
sidecar_key="${prefix}/${sidecar_name}"
local_size=$(wc -c <"$archive" | tr -d ' ')

log "uploading $archive_name to s3://${BACKUP_S3_BUCKET}/${key} ($local_size bytes)"

# Server-side encryption is also the bucket default (s3.tf); --sse here is
# belt-and-suspenders, not a substitute for it — a bucket policy elsewhere
# could in principle be loosened without this script noticing.
aws s3 cp "$archive" "s3://${BACKUP_S3_BUCKET}/${key}" --sse AES256 --only-show-errors
aws s3 cp "$sidecar" "s3://${BACKUP_S3_BUCKET}/${sidecar_key}" --sse AES256 --only-show-errors

remote_size=$(aws s3api head-object --bucket "$BACKUP_S3_BUCKET" --key "$key" --query ContentLength --output text)
if [ "$remote_size" != "$local_size" ]; then
  log "ERROR: size mismatch after upload — local $local_size bytes, s3 reports $remote_size bytes"
  exit 1
fi

log "confirmed: s3://${BACKUP_S3_BUCKET}/${key} ($remote_size bytes, matches local)"
log "sidecar: s3://${BACKUP_S3_BUCKET}/${sidecar_key}"
