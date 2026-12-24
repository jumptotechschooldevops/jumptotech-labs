resource "local_file" "deployment_manifest" {
  filename = "deployment-manifest.json"
  content = jsonencode({
    version  = "1.0.0"
    replicas = 2
  })
}
