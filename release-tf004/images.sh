#!/usr/bin/env bash
# Run once from _004 after build.sh. No release tags or production configuration.
set -euo pipefail
base=jumptotech/lab-terraform:tf004-0c3366da
export PATH="$PWD/tools:$PATH" TRIVY_CACHE_DIR="$PWD/trivy-cache"
curl -fsSL https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_macOS-ARM64.tar.gz -o trivy.tgz
echo '83a0ed9b360e31c07b9bdfed3dadea01136f83fbe3b7f6f57112b2aa033783c5  trivy.tgz' | shasum -a 256 -c -
tar xzf trivy.tgz -C tools trivy
trivy image --download-db-only
for p in standard tf014 archive; do
  tag=$base
  if [[ $p != standard ]]; then tag=$base-$p; fi
  if docker image inspect "$tag" >/dev/null 2>&1; then echo "Refusing to overwrite $tag"; exit 1; fi
  docker build --platform linux/amd64 -t "$tag" "contexts/$p"
  d=evidence/$p
  if [[ $p == archive ]]; then
    sed 's/providers=(kubernetes)/providers=(archive)/' ../scripts/scan-terraform-sandbox.sh > scan-archive
    bash scan-archive "$tag" "$d" tf014
  else
    bash ../scripts/scan-terraform-sandbox.sh "$tag" "$d" "$p"
  fi
  for t in image providers; do
    trivy convert --format cyclonedx --output "$d/$t.cdx.json" "$d/$t.json"
    jq -e '.components|length>1' "$d/$t.cdx.json"
  done
done
bash ../release-tf004/verify-images.sh
python3 ../release-tf004/enrich.py
for f in evidence/{standard,tf014,archive}/*.base.cdx.json; do
  trivy sbom --format json --output "${f%.cdx.json}.json" "$f"
done
trivy fs --scanners license --license-full --format json --output evidence/licenses.json evidence/licenses
python3 ../release-tf004/check.py
