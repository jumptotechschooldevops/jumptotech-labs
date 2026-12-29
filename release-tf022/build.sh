#!/usr/bin/env bash
# Future isolated native builders only. Never run on production.
set -euo pipefail
umask 077
: "${RC:?approved SHA}" "${TREE:?approved tree}"
[[ $(uname -sm) == "Linux x86_64" ]] || exit 64
[[ -s /etc/machine-id && -z $(git ls-files --others) ]] || exit 64
sha256sum -c release-tf022/source.lock
: "${PAIR_ID:?same numeric run ID for the two machines}"
: "${BUILD_INDEX:?1 or 2}"
[[ $PAIR_ID =~ ^[0-9]{8,14}$ && $BUILD_INDEX =~ ^[12]$ ]] || exit 64
[[ $(uname -sm) == 'Linux x86_64' && $EUID != 0 ]] || exit 64
[[ -S /var/run/docker.sock && -z ${DOCKER_CONTEXT:-} && -z ${BUILDX_BUILDER:-} ]] || exit 64
export DOCKER_HOST=unix:///var/run/docker.sock
[[ $(docker buildx inspect --format '{{.Driver}}') == docker ]] || exit 64
[[ $(docker info --format '{{.OSType}}/{{.Architecture}}') == linux/x86_64 ]] || exit 64
[[ $(docker context inspect default --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]] || exit 64
[[ -z $(find /proc/sys/fs/binfmt_misc -name '*qemu*' -print) ]] || exit 64
[[ $(node -v) == v22.23.2 ]] || exit 64
[[ -z ${AWS_PROFILE:-}${AWS_ACCESS_KEY_ID:-}${AWS_SESSION_TOKEN:-}${GITHUB_TOKEN:-}${GH_TOKEN:-} ]] || exit 64
[[ -z $(env | grep -E "^(TRIVY_|GOFLAGS=|GOEXPERIMENT=|NODE_OPTIONS=)" || true) ]] || exit 64
export npm_config_cache="$PWD/_004/npm-cache"
control=$(sha256sum "$0" | cut -d' ' -f1)
[[ $(git rev-parse HEAD) == "$RC" && $(git rev-parse 'HEAD^{tree}') == "${TREE:?expected tree}" ]] || exit 64
[[ -z $(git status --porcelain) && ! -e _004 ]] || exit 64
mkdir -p _004/{proof,bin,src,tools,modules}
chmod 755 _004 _004/bin _004/src _004/tools _004/modules
umask 022
r=$PWD/_004
p=$r/proof
printf '%s\n' "$PAIR_ID" "$control" "$RC" "$TREE" X64 >"$p/run.txt"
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
 [[ $(git -C "$d" rev-parse HEAD) == "$commit" && $(git -C "$d" rev-parse 'HEAD^{tree}') == "$tree" ]] || exit 64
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
export TRIVY_SKIP_DB_UPDATE=true
cp "$TRIVY_CACHE_DIR/db/metadata.json" "$p/db-metadata.json"
(cd "$r"; sha256sum -c ../release-tf022/inputs.lock)
mkdir "$r/apk"
while read -r hash repo file; do
 curl -fsS "https://dl-cdn.alpinelinux.org/alpine/v3.24/$repo/x86_64/$file" -o "$r/apk/$file"
 echo "$hash  $r/apk/$file" | sha256sum -c -
done <release-tf022/apk.lock
python3 release-tf022/pin.py "$r/contexts" "$r/apk"
export SOURCE_DATE_EPOCH
SOURCE_DATE_EPOCH=$(git log -1 --format=%ct)
printf '%s' "$PAIR_ID-$(cat /etc/machine-id)" | sha256sum | cut -d' ' -f1 > "$p/host"
echo "$BUILD_INDEX" >"$p/build-index"
mkdir "$r/npm"
cp package*.json "$r/npm/"
trivy fs --include-dev-deps --scanners vuln --offline-scan -f json -o "$p/npm.json" "$r/npm"
trivy convert -f cyclonedx -o "$p/npm.cdx.json" "$p/npm.json"
for profile in standard tf014; do
 docker buildx build --builder default --no-cache --network none --platform linux/amd64 --provenance=false --sbom=false --build-arg SOURCE_DATE_EPOCH="$SOURCE_DATE_EPOCH" --output "type=oci,dest=$r/$profile.tar,rewrite-timestamp=true" "$r/contexts/$profile"
 image=$(tar -xOf "$r/$profile.tar" index.json | jq -er '.manifests[0].digest')
 docker load -i "$r/$profile.tar"
 docker image inspect "$image" >/dev/null
 bash scripts/scan-terraform-sandbox.sh "$image" "$p/$profile" "$profile"
 for kind in image providers; do
  stem=$p/$profile/$kind
  trivy convert -f cyclonedx -o "$stem.cdx.json" "$stem.json"
  trivy sbom --scanners vuln -f json -o "$stem.rescan.json" "$stem.cdx.json"
 done
done
bash release-tf005/rescan.sh "$p"
python3 -I release-tf005/attest.py test-manifest "$RC" "$(cut -d' ' -f1 "$p/standard/image-id.txt")" "$(cut -d' ' -f1 "$p/tf014/image-id.txt")" "$p" >"$p/test-manifest.json"
python3 release-tf022/coverage.py >"$p/plan.json"
npm ci --ignore-scripts --no-audit
bash release-tf022/database.sh | tee "$p/database.log"
(cd "$r"; sha256sum standard.tar tf014.tar >proof/exports.sha256)
python3 release-tf022/verify.py "$p" "$r" "$RC" >"$p/identity.json"
(cd "$p"; find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum >"$r/checksums"; mv "$r/checksums" SHA256SUMS)
