#!/bin/bash
set -euo pipefail
manifest=$(mktemp)
trap 'rm -f "$manifest"' EXIT
curl --proto '=https' -fLsS --retry 2 --max-time 25 -H 'Accept: application/vnd.oci.image.manifest.v1+json' \
    https://mirror.gcr.io/v2/aquasec/trivy-db/manifests/2 -o "$manifest"
jq -er 'select((.layers|length)==1) | .layers[] |
    select(.mediaType=="application/vnd.aquasec.trivy.db.layer.v1.tar+gzip" and
           (.digest|test("^sha256:[0-9a-f]{64}$")) and (.size < 500000000)) |
    "\(.digest) \(.size)"' "$manifest"
