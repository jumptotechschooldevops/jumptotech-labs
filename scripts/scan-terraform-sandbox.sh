#!/usr/bin/env bash
# Usage: bash scripts/scan-terraform-sandbox.sh LOCAL_IMAGE NEW_REPORT_DIR [standard|tf014|combined]
# Scan the final filesystem and the Go binaries inside the offline provider
# archives. Keep all severities and unfixed findings in the JSON evidence.
set -euo pipefail
umask 077
image=${1:?local image required}
out=${2:?new report directory required}
case "${3:-standard}" in
  standard) providers=(local random) ;;
  tf014) providers=(kubernetes) ;;
  combined) providers=(local random kubernetes) ;;
  *) echo "Unknown Terraform mirror profile" >&2; exit 2 ;;
esac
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
docker cp "$container:/opt/terraform/mirror/." "$work/mirror"
mkdir "$work/bin"
# Reject unexpected packages instead of silently leaving them out of the scan.
[[ $(find "$work/mirror" -name '*.zip' | wc -l) -eq ${#providers[@]} ]]
for provider in "${providers[@]}"; do
  archives=("$work/mirror/registry.terraform.io/hashicorp/$provider"/*.zip)
  [[ ${#archives[@]} == 1 && -f "${archives[0]}" ]]
  unzip -p "${archives[0]}" "terraform-provider-${provider}_v*" >"$work/bin/terraform-provider-$provider"
  # Trivy identifies Go executables by their mode. Never invoke them.
  chmod 0500 "$work/bin/terraform-provider-$provider"
done
# Use the database already refreshed by the image scan.
trivy rootfs --skip-db-update --scanners vuln --format json \
  --output "$out/providers.json" "$work/bin"
jq -e 'any(.Results[]; .Class == "os-pkgs") and any(.Results[]; .Target == "usr/local/bin/terraform")' "$out/image.json" >/dev/null
expected=$(printf 'terraform-provider-%s\n' "${providers[@]}" | jq -R . | jq -s 'sort')
jq -e --argjson expected "$expected" \
  '([.Results[] | select(.Type == "gobinary") | .Target] | sort) == $expected' "$out/providers.json" >/dev/null
printf 'Component\tCritical\tHigh\n'
jq -r '.Results[] | [.Target, ([.Vulnerabilities[]? | select(.Severity=="CRITICAL")]|length),
  ([.Vulnerabilities[]? | select(.Severity=="HIGH")]|length)] | @tsv' "$out/image.json" "$out/providers.json"
