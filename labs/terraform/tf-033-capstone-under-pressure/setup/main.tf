locals {
  deploy_tag = "${var.service_name}-${var.release_channel}"
}

resource "local_file" "release_notes" {
  filename = "release-notes.json"
  content  = jsonencode({ service = var.service_name, channel = var.release_channel })
}

resource "local_file" "status_page" {
  filename = "status.md"
  content  = "Status for ${local_file.release_note.filename}\nTag: ${local.deploy_tags}\n"
}
