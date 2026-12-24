resource "local_file" "service_config" {
  filename = "service-config.json"
  content  = jsonencode({ replicas = 3 })
}

resource "random_integer" "service_port" {
  min = 8000
  max = 9000
}
