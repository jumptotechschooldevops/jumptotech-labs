#!/usr/bin/env bash
# From _004, after build.sh. Separate trees, offline, empty compiler cache.
set -euo pipefail
R=$PWD
recipe=$R/../release-tf004
export PATH="$R/tools/go/bin:$PATH" GOPATH=$R/gopath GOCACHE=$R/second-cache
export GOTOOLCHAIN=local GOENV=off GOWORK=off CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=v1
export GOPROXY=off GOSUMDB=sum.golang.org GOMAXPROCS=3
mkdir again second-cache
for n in terraform-provider-local terraform-provider-random terraform-provider-archive terraform-provider-kubernetes terraform; do
 mkdir "again/$n"
 git -C "src/$n" archive HEAD | tar -xf - -C "again/$n"
 cd "again/$n"
 patch -s -p1 < "$recipe/patches/$n.patch"
 if [[ $n == terraform-provider-kubernetes ]]; then patch -s -p1 < "$recipe/patches/kin.patch"; fi
 go mod verify
 go build -buildvcs=false -trimpath -mod=readonly -ldflags="-X github.com/hashicorp/terraform/version.dev=no" -o "$R/again/$n.bin" .
 cmp "$R/bin/$n" "$R/again/$n.bin"
 echo "MATCH $n"
 cd "$R"
done
