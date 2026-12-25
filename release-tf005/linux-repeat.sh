#!/usr/bin/env bash
# Run at repository root after release-tf004/build.sh; no host Go compiler used.
set -euo pipefail
work=$(mktemp -d "$PWD/_004/repeat005.XXXXXX")
trap 'rm -rf "$work"' EXIT
curl -fsSL https://go.dev/dl/go1.27.5.linux-amd64.tar.gz -o "$work/go.tgz"
echo "174b28eaedab04ef98bf14ee72d24122d14f66fcde618c76028b61d9f88fff91  $work/go.tgz" | shasum -a 256 -c -
mkdir "$work/src"
while read -r n _ commit tree; do
  test "$(git -C "_004/src/$n" rev-parse "$commit^{tree}")" = "$tree"
  mkdir "$work/src/$n"
  git -C "_004/src/$n" archive "$commit" | tar xf - -C "$work/src/$n"
  patch -d "$work/src/$n" -s -p1 <"release-tf004/patches/$n.patch"
  if [[ $n == terraform-provider-kubernetes ]]; then
    patch -d "$work/src/$n" -s -p1 <release-tf004/patches/kin.patch
  fi
done <release-tf004/commits
chmod 755 "$work"
docker run --rm --platform linux/amd64 --network none --cap-drop ALL --security-opt no-new-privileges --user 1000:1000 \
  -v "$work:/r:ro" -v "$PWD/_004/gopath/pkg/mod:/mod:ro" -v "$PWD/release-tf004:/recipe:ro" \
  debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c bash -ec '
cd /tmp
test "$(uname -m)" = x86_64
tar xzf /r/go.tgz
export PATH=/tmp/go/bin:$PATH HOME=/tmp GOPATH=/tmp/modules GOMODCACHE=/mod GOPROXY=off CGO_ENABLED=0 GOTOOLCHAIN=local GOMAXPROCS=4
go version
mkdir bin
for n in terraform-provider-local terraform-provider-random terraform-provider-kubernetes terraform; do
 (cd /r/src/$n; go mod verify; go build -buildvcs=false -trimpath -mod=readonly -ldflags="-X github.com/hashicorp/terraform/version.dev=no" -o /tmp/bin/$n .)
 sha256sum bin/$n
done
grep -v archive /recipe/binaries.sha256 | sha256sum -c -'
