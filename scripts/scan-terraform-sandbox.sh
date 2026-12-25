#!/usr/bin/env bash
# Usage: bash scripts/scan-terraform-sandbox.sh LOCAL_IMAGE NEW_REPORT_DIR
# Scan the final filesystem and the Go binaries inside the offline provider
# archives. Keep all severities and unfixed findings in the JSON evidence.
set -euo pipefail
umask 077
image=${1:?local image required}
out=${2:?new report directory required}
mkdir "$out"
work=$(mktemp -d)
container=''
cleanup() {
  if [[ -n "$container" ]]; then docker rm "$container" >/dev/null; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
id=$(docker image inspect --format '{{.Id}}' "$image")
platform=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$id")
printf '%s %s\n' "$id" "$platform" >"$out/image-id.txt"
trivy image --image-src docker --platform "$platform" --scanners vuln \
  --format json --output "$out/image.json" "$id"
trivy --version >"$out/trivy-version.txt"

# Never run the image or an extracted binary. Only extract known file names
# into a disposable directory, with an explicit destination for each file.
container=$(docker create --pull=never --platform "$platform" --network none \
  --cap-drop ALL --security-opt no-new-privileges "$id")
docker cp "$container:/opt/terraform/mirror/registry.terraform.io/hashicorp" "$work/mirror"
mkdir "$work/bin"
for provider in local random kubernetes; do
  archives=("$work/mirror/$provider"/*.zip)
  [[ ${#archives[@]} == 1 && -f "${archives[0]}" ]]
  unzip -p "${archives[0]}" "terraform-provider-${provider}_v*" >"$work/bin/terraform-provider-$provider"
  # Trivy identifies Go executables by their mode. Never invoke them.
  chmod 0500 "$work/bin/terraform-provider-$provider"
done
# Use the database already refreshed by the image scan.
trivy rootfs --skip-db-update --scanners vuln --format json \
  --output "$out/providers.json" "$work/bin"
jq -e 'any(.Results[]; .Class == "os-pkgs") and any(.Results[]; .Target == "usr/local/bin/terraform")' "$out/image.json" >/dev/null
jq -e '[.Results[] | select(.Type == "gobinary") | .Target] | sort ==
  ["terraform-provider-kubernetes","terraform-provider-local","terraform-provider-random"]' "$out/providers.json" >/dev/null
printf 'Component\tCritical\tHigh\n'
jq -r '.Results[] | [.Target, ([.Vulnerabilities[]? | select(.Severity=="CRITICAL")]|length),
  ([.Vulnerabilities[]? | select(.Severity=="HIGH")]|length)] | @tsv' "$out/image.json" "$out/providers.json"
