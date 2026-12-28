#!/bin/bash
# Uses an already refreshed Trivy DB. Scans one profile at a time.
set -euo pipefail
umask 077
[[ $# == 3 ]] || { echo 'usage: scan-local.sh local|security-1|security-2 TRIVY_CACHE OUTPUT_DIR' >&2; exit 2; }
case "$1" in local|security-1|security-2) variant=$1;; *) exit 2;; esac
cache=$(cd "$2" && pwd -P)
output=$(cd "$3" && pwd -P)
mkdir "$output/oci" "$output/evidence"
docker_local() { docker --context desktop-linux "$@"; }
[[ "$(docker_local context inspect desktop-linux --format '{{.Endpoints.docker.Host}}')" == "unix://$HOME/.docker/run/docker.sock" ]]
temporary=$(mktemp -d "$output/.scanner.XXXXXXXX")
trap 'rm -rf -- "$temporary"' EXIT
cp "$cache/db/metadata.json" "$output/evidence/trivy-db.json"
scanner=${TRIVY_BIN:-trivy}
"$scanner" --version > "$output/evidence/trivy-version.txt"
flags=(--cache-dir "$cache" --timeout 180s --parallel 1 --skip-db-update --skip-java-db-update
    --offline-scan --scanners vuln,license --license-full --format json)
for profile in standard tf014; do
    tag=jumptotech/lab-opentofu:1.13.14-$variant-$profile
    archive="$output/oci/$profile.tar"
    docker_local save "$tag" -o "$archive"
    "$scanner" image "${flags[@]}" --input "$archive" --output "$output/evidence/$profile.scan.json"
    jq -e 'any(.Results[]; .Type=="gobinary" and .Target=="usr/local/bin/tofu") and
        any(.Results[]; .Class=="os-pkgs")' "$output/evidence/$profile.scan.json" >/dev/null
    "$scanner" convert --format cyclonedx --output "$output/evidence/$profile.cdx.json" "$output/evidence/$profile.scan.json"

    mkdir "$temporary/$profile"
    docker_local run --rm --pull never --platform linux/amd64 --network none --cpus=1 --memory=128m \
        --cap-drop ALL --security-opt no-new-privileges --entrypoint /bin/tar "$tag" \
        -C /opt/terraform/mirror -cf - registry.opentofu.org > "$temporary/$profile.tar"
    python3 -B - "$temporary/$profile.tar" "$temporary/$profile" <<'PY'
import re, shutil, sys, tarfile, tempfile, zipfile
from pathlib import Path
dest=Path(sys.argv[2])
with tarfile.open(sys.argv[1]) as archive:
    for item in archive:
        if not item.name.endswith(".zip"):
            continue
        with tempfile.TemporaryFile() as body, archive.extractfile(item) as packed:
            shutil.copyfileobj(packed, body)
            body.seek(0)
            with zipfile.ZipFile(body) as provider:
                binary, = [name for name in provider.namelist()
                           if re.fullmatch(r"terraform-provider-(local|random|kubernetes)(?:_v[0-9.]+(?:_x[0-9]+)?)?", name)]
                with provider.open(binary) as reader, (dest/binary).open("xb") as target:
                    shutil.copyfileobj(reader, target)
                (dest/binary).chmod(0o500)
assert len(list(dest.iterdir())) in (1, 2)
PY
    "$scanner" rootfs "${flags[@]}" "$temporary/$profile" --output "$output/evidence/$profile.providers.scan.json"
    case "$profile" in standard) expected=2;; tf014) expected=1;; esac
    jq -e --argjson expected "$expected" '[.Results[] | select(.Type=="gobinary")] | length==$expected' \
        "$output/evidence/$profile.providers.scan.json" >/dev/null
    "$scanner" convert --format cyclonedx --output "$output/evidence/$profile.providers.cdx.json" \
        "$output/evidence/$profile.providers.scan.json"
done
(cd "$output/oci" && shasum -a 256 standard.tar tf014.tar > SHA256SUMS)
jq -s 'all(.[]; all(.Results[].Vulnerabilities[]?; .Severity != "HIGH" and .Severity != "CRITICAL"))' \
    "$output"/evidence/*.scan.json > "$output/evidence/security-gate.json"
jq -se 'length==4 and all(.[]; (.Results|length)>0 and
    all(.Results[]; (.Vulnerabilities // [] | length)==0))' \
    "$output"/evidence/*.scan.json > "$output/evidence/production-vulnerability-gate.json"
