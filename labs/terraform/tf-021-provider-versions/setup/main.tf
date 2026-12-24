# Seeded by the platform when this lab starts. The provider requirements
# this configuration needs are deliberately missing — that is your task.

resource "local_file" "deployment_manifest" {
  filename = "deployment-manifest.txt"
  content  = "managed by terraform\n"
}

resource "random_pet" "release_tag" {
  length = 2
}
