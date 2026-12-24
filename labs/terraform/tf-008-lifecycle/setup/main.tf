# The compliance environment, as the team runs it today. None of these three
# resources yet says anything about how Terraform should treat it when
# things change — that is what this lab asks you to add.

variable "drill_marker" {
  type        = string
  description = "Value the incident-drill process rewrites on this environment's watcher."
  default     = "scheduled"
}

# Regulators require this log to survive for the life of the environment. A
# `terraform destroy` here would take it with them.
resource "local_file" "audit_log" {
  filename = "audit.log"
  content  = "audit trail opened for the compliance environment\n"
}

# The release identifier is referenced by other systems once it exists.
# Replacing it by destroying the old one first leaves a window where nothing
# has a valid identifier at all.
resource "random_pet" "release" {
  length    = 2
  separator = "-"
}

# An incident-drill process periodically rewrites this watcher's keeper to
# simulate a real alert. Terraform keeps trying to put it back, and every
# drill shows up as a pending change nobody actually wants to apply.
resource "random_pet" "incident_watcher" {
  length = 1
  keepers = {
    drill_marker = var.drill_marker
  }
}
