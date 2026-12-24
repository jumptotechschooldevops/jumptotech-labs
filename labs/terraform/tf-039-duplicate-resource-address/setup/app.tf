# Added independently by the application sub-team, in a different PR
# merged the same week, to record how many replicas payments-api runs.
resource "local_file" "service_manifest" {
  filename = "manifest.json"
  content = jsonencode({
    service  = "payments-api"
    replicas = 3
  })
}
