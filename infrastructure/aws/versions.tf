terraform {
  required_version = ">= 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.70"
    }
  }

  # No backend block on purpose. State for a resource that has never been
  # created does not need a home yet; configure a remote backend (S3 +
  # DynamoDB lock table, or Terraform Cloud) as a deliberate step before the
  # first real `terraform apply`, not before.
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "jumptotech-labs"
      Environment = "private-beta"
      ManagedBy   = "terraform"
    }
  }
}
