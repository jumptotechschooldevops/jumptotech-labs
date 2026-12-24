# A teammate refactored this module's outputs and, while renaming a
# field in the dashboard that consumes `manifest_replicas`, typo'd the
# JSON key it reads back out of the manifest — and wrapped the read in
# `try()` "to be safe" against a missing key. Terraform cannot tell a
# typo'd key apart from a genuinely absent one, so it never fails: it
# just silently falls through to the fallback value below, every time.

output "manifest_path" {
  value = local_file.service_manifest_v2.filename
}

output "manifest_replicas" {
  value = try(jsondecode(local_file.service_manifest_v2.content).replica_count, 0)
}
