resource "terraform_data" "healthy_rollout" {
  input = "release-ledger-api"
  provisioner "local-exec" {
    command = "sleep 3 && echo 'rollout complete' >> rollout.log"
  }
}

resource "terraform_data" "stuck_rollout" {
  input = "release-payments-api"
  provisioner "local-exec" {
    command = "timeout 5 sh -c 'while true; do sleep 1; done'; echo 'NEVER COMPLETED ON ITS OWN - bounded by timeout after 5s' >> rollout.log"
  }
}
