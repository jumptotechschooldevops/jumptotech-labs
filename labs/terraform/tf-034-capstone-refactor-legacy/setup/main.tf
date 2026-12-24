resource "local_file" "network_config" {
  filename = "network/config.json"
  content  = jsonencode({ cidr = "10.0.0.0/16" })
}

resource "local_file" "network_firewall_rules" {
  filename = "network/firewall.json"
  content  = jsonencode({ allow = ["443", "22"] })
}

# Leftover from an abandoned refactor attempt before this one. Still
# referenced by a legacy process reading the file directly off disk — do
# not let anything destroy network/config-v1-deprecated.json.
resource "local_file" "network_config_v1" {
  filename = "network/config-v1-deprecated.json"
  content  = jsonencode({ cidr = "10.0.0.0/16", note = "superseded" })
}
