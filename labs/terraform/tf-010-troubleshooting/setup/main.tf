locals {
  service_label = upper(var.service_name)
  summary_line  = "${local.service_labels} is live"
}

resource "local_file" "settings" {
  filename = "settings.json"
  content = jsonencode({
    service     = var.service_name
    environment = var.environment
  })
}

resource "local_file" "runbook" {
  filename = "runbook.md"
  content  = "Runbook for ${local_file.setting.filename}\n${local.summary_line}\n"
}

module "audit" {
  source = "./modules/audit"

  environment = var.environment
}
