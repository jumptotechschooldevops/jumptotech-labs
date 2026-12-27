#!/usr/bin/env bash
# GitHub-hosted runner only. No cache restore, credentials, secrets or live data.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
[[ $(uname -sm) == 'Linux x86_64' && $RUNNER_ARCH == X64 ]]
[[ $(git rev-parse HEAD) == "$RC" && $(git rev-parse 'HEAD^{tree}') == "${TREE:?expected tree}" ]]
[[ -z $(git status --porcelain) && ! -e _004 ]]
mkdir -p _004/{proof,bin,src,tools,modules}
r=$PWD/_004
p=$r/proof
printf '%s\n' "$GITHUB_RUN_ID" "$GITHUB_SHA" "$RC" "$TREE" "$RUNNER_ARCH" >"$p/run.txt"
uname -sm >>"$p/run.txt"
docker version --format '{{.Server.Arch}}' | tee -a "$p/run.txt" | grep -qx amd64
cp release-tf004/{sources,commits,binaries.sha256} "$r/"
cp release-tf004/{commits,binaries.sha256} "$p/"
curl -fsSL https://go.dev/dl/go1.27.5.linux-amd64.tar.gz -o "$r/go.tgz"
echo "174b28eaedab04ef98bf14ee72d24122d14f66fcde618c76028b61d9f88fff91  $r/go.tgz" | sha256sum -c -
tar -C "$r/tools" -xzf "$r/go.tgz"
export PATH="$r/tools/go/bin:$r/tools:$PATH" GOPATH="$r/modules" GOMODCACHE="$r/modules/pkg/mod" GOENV=off GOWORK=off GOTOOLCHAIN=local CGO_ENABLED=0
export GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org
while read -r n tag commit tree; do
 d=$r/src/$n
 git clone -q --depth 1 --branch "$tag" "https://github.com/hashicorp/$n.git" "$d"
 [[ $(git -C "$d" rev-parse HEAD) == "$commit" && $(git -C "$d" rev-parse 'HEAD^{tree}') == "$tree" ]]
 git -C "$d" fsck --full --strict --no-dangling
 curl -fsSL "https://api.github.com/repos/hashicorp/$n/commits/$commit" |
  jq -e --arg sha "$commit" 'select(.sha==$sha and .commit.verification.verified==true and .commit.verification.reason=="valid")|{sha,verified:.commit.verification.verified}' >"$p/$n.json"
 git -C "$d" apply "$PWD/release-tf004/patches/$n.patch"
 if [[ $n == terraform-provider-kubernetes ]]; then
  git -C "$d" apply "$PWD/release-tf004/patches/kin.patch"
  cp release-tf005/openapi_test.go "$d/manifest/openapi/tf005_test.go"
  (cd "$d"; go list -mod=readonly -deps -test ./manifest/openapi >/dev/null)
 fi
 (cd "$d"; go list -mod=readonly -deps . >/dev/null; go mod verify)
done <release-tf004/commits
docker run --rm --platform linux/amd64 --network none --cap-drop ALL --security-opt no-new-privileges \
 --user "$(id -u):$(id -g)" -v "$r:/r:ro" -v "$r/bin:/output" \
 debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c bash -ec '
 export HOME=/tmp GOPATH=/tmp/modules GOMODCACHE=/r/modules/pkg/mod PATH=/r/tools/go/bin:$PATH CGO_ENABLED=0 GOPROXY=off GOTOOLCHAIN=local
 go version
 for d in /r/src/*; do
  cd "$d"
  go mod verify
  go build -trimpath -buildvcs=false -mod=readonly -ldflags="-X github.com/hashicorp/terraform/version.dev=no" -o "/output/${d##*/}" .
 done
 cd /r/src/terraform-provider-kubernetes
 go test -mod=readonly -count=1 ./manifest/openapi' | tee "$p/offline.log"
(cd "$r"; sha256sum -c binaries.sha256; python3 ../release-tf004/package.py) | tee "$p/match.log"
curl -fsSL https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz -o "$r/trivy.tgz"
echo "c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6  $r/trivy.tgz" | sha256sum -c -
tar -C "$r/tools" -xzf "$r/trivy.tgz" trivy
export TRIVY_CACHE_DIR=$r/trivy-cache
trivy image --download-db-only
for profile in standard tf014; do
 image=jtt-ci-$GITHUB_RUN_ID:$profile
 docker build --platform linux/amd64 -t "$image" "$r/contexts/$profile"
 bash scripts/scan-terraform-sandbox.sh "$image" "$p/$profile" "$profile"
 for kind in image providers; do
  stem=$p/$profile/$kind
  trivy convert -f cyclonedx -o "$stem.cdx.json" "$stem.json"
  trivy sbom --scanners vuln -f json -o "$stem.rescan.json" "$stem.cdx.json"
 done
done
bash release-tf005/rescan.sh "$p"
python3 -I release-tf005/attest.py test-manifest "$RC" "$(cut -d' ' -f1 "$p/standard/image-id.txt")" "$(cut -d' ' -f1 "$p/tf014/image-id.txt")" "$p" >"$p/test-manifest.json"
npm ci
npm run validate:labs -- --strict | tee "$p/catalog.log"
node_modules/.bin/vitest run --root services/verifier test/terraform-incorrect test/terraform-tf014 | tee "$p/tests.log"
JTT_TEST_RUN_ID="tf008$GITHUB_RUN_ID" bash scripts/db-restore-drill.sh >"$p/synthetic.log" 2>&1
grep -q 'RESTORE DRILL PASSED' "$p/synthetic.log"
(cd "$p"; find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum >"$r/checksums"; mv "$r/checksums" SHA256SUMS)
