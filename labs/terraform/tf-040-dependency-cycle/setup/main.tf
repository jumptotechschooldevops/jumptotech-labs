# Two paired configuration records for the ledger service's primary and
# secondary replicas. Someone wanted each to record that it is paired
# with the other, and wired that up by having each one read the other's
# filename directly.
resource "local_file" "primary" {
  filename = "primary.json"
  content = jsonencode({
    role = "primary"
    peer = local_file.secondary.filename
  })
}

resource "local_file" "secondary" {
  filename = "secondary.json"
  content = jsonencode({
    role = "secondary"
    peer = local_file.primary.filename
  })
}
