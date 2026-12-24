# The checkout platform's service registry, as it has run for months.
# `legacy-batch` is being decommissioned this week — that is the only
# intended change.
variable "services" {
  type    = list(string)
  default = ["legacy-batch", "checkout-api", "inventory-api"]
}

resource "local_file" "service_config" {
  for_each = toset([for idx, name in var.services : tostring(idx)])
  filename = "config/${var.services[tonumber(each.key)]}.json"
  content  = jsonencode({ name = var.services[tonumber(each.key)] })
}
