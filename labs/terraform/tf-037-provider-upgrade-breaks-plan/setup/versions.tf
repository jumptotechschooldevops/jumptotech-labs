# Edited yesterday as part of "PLAT-2291: routine dependency bump."
# Nothing has initialized since.
terraform {
  required_version = ">= 1.5.0"
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.9.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 4.0"
    }
  }
}
