resource "random_pet" "release_tag" {
  length    = 2
  separator = "-"
}

resource "local_file" "release_manifest" {
  filename = "release-manifest.json"
  content = jsonencode({
    service     = "nexamarket-checkout"
    release_tag = random_pet.release_tag.id
  })
}
