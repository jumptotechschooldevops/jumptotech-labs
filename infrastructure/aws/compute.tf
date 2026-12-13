# The beta host: one Ubuntu LTS instance running the existing Docker
# Compose stack (docs/runbooks/private-beta-deployment.md is the
# authority for everything after the instance boots — this file only
# gets a bare Ubuntu host with Docker installed and SSM reachable to
# that point).

data "aws_ssm_parameter" "ubuntu_24_04" {
  # Canonical's published parameter for the latest Ubuntu 24.04 LTS amd64
  # AMI in this region. Resolved at plan/apply time, not pinned here, so
  # this file never goes stale against a retired AMI id.
  #
  # The deploy role's RunInstancesOnlyTheApprovedAmiExactId statement
  # (deploy-identity-policy.json, mirrored in the boundary) must name this
  # exact AMI id via ec2:ImageID — see "Upgrading the approved AMI" in
  # README.md for the required steps whenever this value changes.
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

resource "aws_eip" "host" {
  domain = "vpc"
  tags   = { Name = "jtt-private-beta-host" }
}

resource "aws_instance" "host" {
  ami                    = data.aws_ssm_parameter.ubuntu_24_04.value
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.edge.id]
  iam_instance_profile   = aws_iam_instance_profile.host.name

  # IMDSv2 only, hop limit 1: the one hardening step release-checklist.md
  # row A-8 calls out as needed on any cloud VM, closing the half of the
  # sandbox-to-metadata risk that is cloud-specific. A Docker-track
  # sandbox cannot reach 169.254.169.254 through a non-token GET even if
  # the host-level iptables rule in the deployment runbook were ever
  # skipped.
  metadata_options {
    http_tokens                 = "required"
    http_endpoint               = "enabled"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_size_gb
    iops                  = var.root_volume_iops
    throughput            = var.root_volume_throughput_mbps
    encrypted             = true
    delete_on_termination = true
  }

  # Docker Engine only. Everything else — cloning the repo, .env,
  # secrets, TLS, the actual `prod up` — is the deployment runbook's job,
  # by design: a Terraform user_data block is the wrong place to encode
  # application deployment steps that the runbook already owns and that
  # Team 1 may also need to change.
  user_data = <<-EOF
    #!/usr/bin/env bash
    set -euo pipefail
    apt-get update
    apt-get install -y ca-certificates curl
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    echo \
      "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
      > /etc/apt/sources.list.d/docker.list
    apt-get update
    apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
    systemctl enable --now docker
  EOF

  tags = { Name = "jtt-private-beta-host" }
}

resource "aws_eip_association" "host" {
  instance_id   = aws_instance.host.id
  allocation_id = aws_eip.host.id
}
