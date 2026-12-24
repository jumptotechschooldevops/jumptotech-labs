variable "environment" {
  type    = string
  default = "staging"
}

resource "local_file" "release_manifest" {
  filename = "release-manifest.json"
  content  = jsonencode({ environment = var.environment, build = "ci" })
}
