# A fictional, disposable training value stands in for a real database
# credential throughout this lab. Never a real one.
variable "service_name" {
  type    = string
  default = "fintrust-ledger"
}

variable "database_password" {
  type    = string
  default = "training-fixture-value-never-real"
}

resource "local_file" "service_manifest" {
  filename = "service-manifest.json"
  content  = jsonencode({ service = var.service_name })
}

output "service_name_output" {
  value = var.service_name
}

output "database_password_output" {
  value = var.database_password
}
