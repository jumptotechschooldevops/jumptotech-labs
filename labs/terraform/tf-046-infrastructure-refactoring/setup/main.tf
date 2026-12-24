# Three services' config files, each added by copy-pasting the previous
# block and changing three things. This is how it actually grew: nobody
# sat down and designed three resources, three people each needed one
# more service and reached for the fastest way to get it done.
resource "local_file" "checkout_config" {
  filename = "config/checkout.json"
  content  = jsonencode({ service = "checkout", replicas = 2 })
}

resource "local_file" "inventory_config" {
  filename = "config/inventory.json"
  content  = jsonencode({ service = "inventory", replicas = 4 })
}

resource "local_file" "billing_config" {
  filename = "config/billing.json"
  content  = jsonencode({ service = "billing", replicas = 1 })
}
