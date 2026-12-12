# Administration goes through SSM Session Manager, not SSH — no inbound
# port to misconfigure, and no host listener a Docker-track sandbox shell
# could reach (release-checklist.md row A-8). The role is scoped to
# exactly two things: SSM core, and — only once the owner has decided the
# off-host backup destination (D7) and set backup_bucket_enabled=true —
# put/get on one named bucket. Nothing self-modifying: this role cannot
# change IAM, create other roles, or touch any resource outside those two
# grants.
#
# permissions_boundary is not optional here: the deploy role's own policy
# (infrastructure/aws/deploy-identity-policy.json,
# CreateTheEc2HostRoleOnlyWithItsRequiredBoundary) requires
# iam:PermissionsBoundary to equal exactly this ARN on every CreateRole
# call for this role name — omit it here and `terraform apply` is denied,
# by design. The boundary itself (ec2-host-role-boundary-policy.json) caps
# this role's effective permissions to Session Manager + this one backup
# bucket, no matter what ends up in its inline policy — closing the
# indirect escalation path the deploy role would otherwise have through
# iam:PutRolePolicy + iam:PassRole + ec2:RunInstances. The boundary policy
# object itself must be created by an independently authorized
# administrator (see infrastructure/aws/README.md) — the deploy role has
# no iam:CreatePolicy permission at all.

data "aws_iam_policy_document" "assume_ec2" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "host" {
  name                 = "jtt-private-beta-host"
  assume_role_policy   = data.aws_iam_policy_document.assume_ec2.json
  permissions_boundary = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:policy/jtt-ec2-host-role-boundary"

  tags = { Name = "jtt-private-beta-host" }
}

resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.host.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "backup_bucket" {
  count = var.backup_bucket_enabled ? 1 : 0

  statement {
    sid       = "ListOwnBucket"
    actions   = ["s3:ListBucket"]
    resources = ["arn:aws:s3:::${local.backup_bucket_name}"]
  }

  statement {
    sid = "ReadWriteOwnBucketObjectsOnly"
    # No s3:DeleteObject, deliberately (see this file's header comment):
    # the instance that writes backups should not also be able to erase
    # them if it is ever compromised. Expiry is the bucket's own lifecycle
    # rule (s3.tf), which this role has no say over.
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["arn:aws:s3:::${local.backup_bucket_name}/*"]
  }
}

resource "aws_iam_role_policy" "backup_bucket" {
  count  = var.backup_bucket_enabled ? 1 : 0
  name   = "jtt-private-beta-backup-bucket"
  role   = aws_iam_role.host.id
  policy = data.aws_iam_policy_document.backup_bucket[0].json
}

resource "aws_iam_instance_profile" "host" {
  name = "jtt-private-beta-host"
  role = aws_iam_role.host.name
}
