variable "environment" {
  type = string
}
variable "replica_count" {
  type = number
}

resource "local_file" "app_config" {
  filename = "app-${var.environment}.json"
  content  = jsonencode({ environment = var.environment, replicas = var.replica_count })
}

output "environment_name" {
  value = var.environment
}
output "replica_count_output" {
  value = var.replica_count
}
