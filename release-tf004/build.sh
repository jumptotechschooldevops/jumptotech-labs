#!/usr/bin/env bash
# From the root of the isolated worktree, using a new _004 directory.
set -euo pipefail
cd "$(dirname "$0")/.."
recipe=$PWD/release-tf004
mkdir _004
cd _004
mkdir src evidence tools bin
cp "$recipe/sources" .
curl --fail --silent --show-error --location https://go.dev/dl/go1.27.5.darwin-arm64.tar.gz -o go.tgz
echo 'fc3e42ad253316ca380b8c79650e5949a2070035240bcba14020400eef19d2b0  go.tgz' | shasum -a 256 -c -
tar xzf go.tgz -C tools
export PATH="$PWD/tools/go/bin:$PATH" GOPATH=$PWD/gopath GOCACHE=$PWD/cache
export GOTOOLCHAIN=local GOENV=off GOWORK=off CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=v1
export GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org GOMAXPROCS=4
root=$PWD
while read -r n tag commit tree; do
  git clone --depth 1 --branch "$tag" "https://github.com/hashicorp/$n.git" "src/$n"
  cd "src/$n"
  test "$(git rev-parse HEAD)" = "$commit"
  test "$(git rev-parse 'HEAD^{tree}')" = "$tree"
  git fsck --full --strict --no-dangling
  curl -fsSL "https://api.github.com/repos/hashicorp/$n/commits/$commit" |
    jq -e --arg sha "$commit" 'select(.sha==$sha and .commit.verification.verified==true) | {sha,verification:.commit.verification.verified,reason:.commit.verification.reason}' >"$root/evidence/$n.json"
  git apply "$recipe/patches/$n.patch"
  if [[ $n == terraform-provider-kubernetes ]]; then git apply "$recipe/patches/kin.patch"; fi
  go list -mod=readonly -deps -f '{{with .Module}}{{.Path}} {{.Version}} {{.Sum}}{{end}}' . | sort -u >"$root/evidence/$n.used"
  go mod verify
  GOPROXY=off go build -buildvcs=false -trimpath -mod=readonly -ldflags="-X github.com/hashicorp/terraform/version.dev=no" -o "$root/bin/$n" .
  go version -m "$root/bin/$n" >"$root/evidence/$n.buildinfo"
  cd "$root"
done < "$recipe/commits"
shasum -a 256 -c "$recipe/binaries.sha256"
python3 "$recipe/licenses.py"
python3 "$recipe/package.py"
