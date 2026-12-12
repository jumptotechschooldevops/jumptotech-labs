# Cost guardrail for the beta host (owner-approved thresholds, 2026-12-12):
# $250 / $300 / $350 against the $272/mo estimate (README.md). This is a
# notification, not an enforcement control — AWS Budgets cannot stop
# spending; it can only tell a human. Nothing else in this plan reacts to
# a budget alert automatically, deliberately: an automatic shutdown of the
# beta host because of a billing anomaly is a bigger outage than most
# billing anomalies, and that tradeoff is the owner's to make, not a
# default.

variable "budget_alert_emails" {
  description = <<-EOT
    Required, no default: who AWS Budgets emails at each threshold. Not
    committed anywhere with a real value — pass it at apply time
    (-var or a .tfvars file that is itself git-ignored, same discipline
    as every other credential in this plan).
  EOT
  type        = list(string)
}

resource "aws_budgets_budget" "monthly" {
  name         = "jtt-private-beta-monthly"
  budget_type  = "COST"
  limit_amount = "350"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "TagKeyValue"
    values = ["user:Project$jumptotech-labs"]
  }

  dynamic "notification" {
    for_each = [250, 300, 350]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "ABSOLUTE_VALUE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = var.budget_alert_emails
    }
  }

  # Forecasted, not just actual: a warning before the month closes rather
  # than only after the $350 line is already crossed.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = var.budget_alert_emails
  }
}
