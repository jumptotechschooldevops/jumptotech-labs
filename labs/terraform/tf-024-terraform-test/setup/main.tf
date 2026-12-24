# The module this lab asks you to test — not to change.

variable "service_name" {
  type = string
  validation {
    condition     = length(var.service_name) > 0
    error_message = "service_name must not be empty."
  }
}

variable "replica_count" {
  type = number
  validation {
    condition     = var.replica_count > 0
    error_message = "replica_count must be greater than zero."
  }
}

resource "local_file" "app_config" {
  filename = "${var.service_name}.json"
  content = jsonencode({
    service  = var.service_name
    replicas = var.replica_count
  })
}

output "config_path" {
  value = local_file.app_config.filename
}
