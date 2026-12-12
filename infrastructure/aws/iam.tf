# Administration goes through SSM Session Manager, not SSH — no inbound
# port to misconfigure, and no host listener a Docker-track sandbox shell
# could reach (release-checklist.md row A-8). The role is scoped to
# exactly two things: SSM core, and — only once the owner has decided the
# off-host backup destination (D7) and set backup_bucket_enabled=true —
# put/get on one named bucket. Nothing self-modifying: this role cannot
# change IAM, create other roles, or touch any resource outside those two
# grants.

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
  name               = "jtt-private-beta-host"
  assume_role_policy = data.aws_iam_policy_document.assume_ec2.json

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
    resources = ["arn:aws:s3:::${var.backup_bucket_name}"]
  }

  statement {
    sid       = "ReadWriteOwnBucketObjectsOnly"
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["arn:aws:s3:::${var.backup_bucket_name}/*"]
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
