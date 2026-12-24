resource "local_file" "service_manifest_v2" {
  filename = "generated/service-manifest.json"
  content = jsonencode({
    service  = "checkout-api"
    replicas = 3
    region   = "eu-west-1"
  })
}
