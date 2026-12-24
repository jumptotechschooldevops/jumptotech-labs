# Added by the networking sub-team, in their own PR, to record which
# region payments-api runs in.
resource "local_file" "service_manifest" {
  filename = "manifest.json"
  content = jsonencode({
    service = "payments-api"
    region  = "eu-west-1"
  })
}
