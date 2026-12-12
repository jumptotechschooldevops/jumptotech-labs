# Off-host backup storage (D7, decided 2026-12-12). Private, encrypted,
# versioned, with the instance role able to write and read but never
# delete — a compromised host can still overwrite today's backup key with
# garbage, but cannot erase yesterday's, and the lifecycle rule below (not
# the instance) is what eventually ages objects out.

data "aws_caller_identity" "current" {}

locals {
  # Globally unique without the owner having to pick a name: S3 bucket
  # names collide across every AWS customer, not just this account.
  backup_bucket_name = var.backup_bucket_name != "" ? var.backup_bucket_name : "jtt-private-beta-backups-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket" "backups" {
  count  = var.backup_bucket_enabled ? 1 : 0
  bucket = local.backup_bucket_name

  tags = { Name = "jtt-private-beta-backups" }
}

resource "aws_s3_bucket_public_access_block" "backups" {
  count  = var.backup_bucket_enabled ? 1 : 0
  bucket = aws_s3_bucket.backups[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "backups" {
  count  = var.backup_bucket_enabled ? 1 : 0
  bucket = aws_s3_bucket.backups[0].id

  rule {
    object_ownership = "BucketOwnerEnforced" # no ACLs at all; IAM policy is the only access path
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "backups" {
  count  = var.backup_bucket_enabled ? 1 : 0
  bucket = aws_s3_bucket.backups[0].id

  rule {
    apply_server_side_encryption_by_default {
      # SSE-S3 (AES256), not SSE-KMS: a customer-managed key adds ~$1/mo
      # plus per-request cost for a 5-student beta's backup volume, with
      # no practical benefit here — this bucket has no cross-account
      # sharing and the instance role is already the only writer/reader.
      # Revisit if that changes.
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_versioning" "backups" {
  count  = var.backup_bucket_enabled ? 1 : 0
  bucket = aws_s3_bucket.backups[0].id

  versioning_configuration {
    status = "Enabled" # an overwritten or corrupted upload is still recoverable from a prior version
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "backups" {
  count  = var.backup_bucket_enabled ? 1 : 0
  bucket = aws_s3_bucket.backups[0].id

  rule {
    id     = "expire-old-backups"
    status = "Enabled"

    filter {}

    expiration {
      days = var.backup_retention_days
    }

    noncurrent_version_expiration {
      noncurrent_days = var.backup_retention_days
    }
  }
}

output "backup_bucket_name" {
  value       = var.backup_bucket_enabled ? aws_s3_bucket.backups[0].bucket : null
  description = "Set BACKUP_S3_BUCKET to this on the host, for scripts/backup-copy-hook-s3.sh and scripts/restore-validate-s3.sh."
}
