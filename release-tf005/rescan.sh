#!/usr/bin/env bash
set -euo pipefail
out=${1:?evidence directory required}
(cd _004; python3 ../release-tf004/enrich.py "$out")
for f in "$out"/{standard,tf014}/{image,providers}.base.cdx.json; do
  trivy sbom --scanners vuln -f json -o "${f%.cdx.json}.json" "$f"
done
