#!/usr/bin/env bash
set -euo pipefail
tag=jumptotech/lab-terraform:tf004-0c3366da-archive
docker run --platform linux/amd64 --pull=never --rm -i --cap-drop ALL --security-opt no-new-privileges --network none --pids-limit 128 --memory 512m --cpus 1 --memory-swap 512m --tmpfs /tmp:rw,noexec,nosuid,nodev,size=128m "$tag" sh -ec '
test "$(id -u)" = 1001
cd /home/student
cat >main.tf
terraform init -backend=false -input=false >&2
terraform validate >&2
terraform plan -out=plan -input=false >&2
terraform show -json plan
' <../release-tf004/archive.tf >evidence/archive-plan.json
jq -e '.resource_changes | length==1 and .[0].address=="archive_file.bundle" and .[0].change.actions==["create"] and (.[0].change.after.source | length==5 and (map({key:.filename,value:.content})|from_entries)=={"SERVICE_NAME":"ledger-api","REGION":"local","LOG_LEVEL":"info","app-config":"/etc/app/config","tls-certs":"/etc/app/tls"})' evidence/archive-plan.json
