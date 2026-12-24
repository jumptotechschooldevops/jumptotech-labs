# EstateFlow's existing infrastructure, as it stands today — three
# resources, all declared directly at the root. Your task is to move them
# into a reusable module without destroying or recreating any of them.

resource "local_file" "app_manifest" {
  filename = "app-manifest.json"
  content  = jsonencode({ app = "estateflow" })
}

resource "random_pet" "release_id" {
  length = 2
}

resource "local_file" "release_record" {
  filename = "release-record.txt"
  content  = "release: ${random_pet.release_id.id}\n"
}
