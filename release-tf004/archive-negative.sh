#!/usr/bin/env bash
# Working directory _004. Compare outputs with a changed input, then a real invalid config.
set -euo pipefail
tag=jumptotech/lab-terraform:tf004-0c3366da-archive
docker run --platform linux/amd64 --pull=never --rm -i --cap-drop ALL --security-opt no-new-privileges --network none --pids-limit 128 --memory 512m --memory-swap 512m --cpus 1 --tmpfs /tmp:rw,noexec,nosuid,nodev,size=128m "$tag" sh -ec '
test "$(id -u)" = 1001
cd /home/student
cat >main.tf
terraform init -backend=false -input=false >&2
echo "service_env={ SERVICE_NAME=\"demo\", LOG_LEVEL=\"debug\" }" >terraform.tfvars
echo "config_volumes=[{name=\"extra\",mount_path=\"/opt/demo\"}]" >>terraform.tfvars
terraform plan -input=false -out=modified >&2
terraform show -json modified
sed -i "s/iterator = vol/iterator = other/" main.tf
if terraform plan -no-color -input=false >negative.txt 2>&1; then exit 1; fi
cat negative.txt >&2
grep -q "vol.value" negative.txt
grep -q "Error:" negative.txt
' <../release-tf004/archive.tf >evidence/changed-plan.json
jq -e '.resource_changes[0].change.after.source | length==3 and (map({key:.filename,value:.content})|from_entries)=={"SERVICE_NAME":"demo","LOG_LEVEL":"debug","extra":"/opt/demo"}' evidence/changed-plan.json
