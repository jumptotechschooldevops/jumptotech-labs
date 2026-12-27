terraform {
  required_providers {
    archive = { source = "hashicorp/archive", version = "2.8.1" }
  }
}
variable "service_env" {
  type = map(string)
  default = { SERVICE_NAME = "ledger-api", LOG_LEVEL = "info", REGION = "local" }
}
variable "config_volumes" {
  type = list(object({ name = string, mount_path = string }))
  default = [{ name = "app-config", mount_path = "/etc/app/config" }, { name = "tls-certs", mount_path = "/etc/app/tls" }]
}
resource "archive_file" "bundle" {
  type = "zip"
  output_path = "bundle.zip"
  dynamic "source" {
    for_each = var.service_env
    content {
      filename = source.key
      content = source.value
    }
  }
  dynamic "source" {
    for_each = var.config_volumes
    iterator = vol
    content {
      filename = vol.value.name
      content = vol.value.mount_path
    }
  }
}
