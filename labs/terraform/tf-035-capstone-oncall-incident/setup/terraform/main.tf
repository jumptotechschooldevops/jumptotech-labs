resource "local_file" "service_config" {
  filename = "service-config.json"
  content  = jsonencode({ replicas = 3, region = "us-east-1" })
}

resource "terraform_data" "slow_deploy" {
  input = "deploy-1"
  provisioner "local-exec" {
    command = "sleep 3"
  }
}
