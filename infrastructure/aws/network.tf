# One public subnet, one host. Nothing here needs multi-AZ or a NAT
# gateway — there is exactly one instance, and a NAT gateway alone would
# roughly double this plan's monthly cost for no private-subnet workload
# that needs it.

data "aws_availability_zones" "available" {
  state = "available"
}

resource "aws_vpc" "beta" {
  cidr_block           = "10.42.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = "jtt-private-beta" }
}

resource "aws_internet_gateway" "beta" {
  vpc_id = aws_vpc.beta.id

  tags = { Name = "jtt-private-beta" }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.beta.id
  cidr_block              = "10.42.1.0/24"
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = false # the instance gets a stable Elastic IP instead, see compute.tf

  tags = { Name = "jtt-private-beta-public" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.beta.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.beta.id
  }

  tags = { Name = "jtt-private-beta-public" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

# Inbound: 80 and 443 only, from the configured CIDRs. No SSH — see
# var.ssh_access_enabled in variables.tf. Egress is open: the host pulls
# base images from Docker Hub, npm packages, Kubernetes binaries, reaches
# the identity provider and the ACME CA, and ships alerts/backups outbound
# (docs/runbooks/private-beta-deployment.md). A default-deny egress list
# would need to enumerate all of those and is not built here.
resource "aws_security_group" "edge" {
  name        = "jtt-private-beta-edge"
  description = "Public web edge: 80/443 inbound only, no SSH"
  vpc_id      = aws_vpc.beta.id

  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = var.allowed_http_cidrs
  }

  ingress {
    description = "HTTP (ACME challenge + redirect to HTTPS)"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = var.allowed_http_cidrs
  }

  dynamic "ingress" {
    for_each = var.ssh_access_enabled ? [1] : []
    content {
      description = "SSH — only present when ssh_access_enabled=true, which this plan does not set"
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = var.allowed_http_cidrs
    }
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "jtt-private-beta-edge" }
}
