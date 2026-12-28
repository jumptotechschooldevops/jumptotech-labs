#!/bin/bash
# Rebuild the signed release's source revision with the versioned dependency patch.
# Inputs are pre-fetched, verified source and a checked Go toolchain and module
# cache. The resulting executable is a JumpToTech build, not an upstream release.
set -euo pipefail
umask 077
[[ $# == 5 ]] || {
    echo 'usage: build-remediated-cli.sh SOURCE_TAR VERIFIED_OFFICIAL_CLI GO_BINARY MODULE_CACHE NEW_BUILD_DIR' >&2
    exit 2
}
here=$(cd "$(dirname "$0")" && pwd -P)
archive=$1
official=$2
go=$3
modules=$4
out=$5
[[ "$archive" == /* && "$official" == /* && "$go" == /* && "$modules" == /* && "$out" == /* ]]
printf '%s  %s\n' \
    aa3f27f4fb16c1ed266f98d56e87deab384eb4765557341bf2349fef88e1320d "$archive" \
    f1f1fceb3869458c8a2c0155fb3cda1d67b36f83507fc77f703b4eb9d3def6e2 "$official" | shasum -a 256 -c -
"$go" version -m "$official" | awk '
    $1=="build" && $2=="vcs.revision=6e8f8389e3dfe6eeb1f3857676b126144b25c640"{ok=1}
    END{exit !ok}
'
[[ "$("$go" version | awk '{print $3}')" == go1.27.5 ]]
mkdir "$out"
mkdir "$out/source" "$out/gocache"
tar -xzf "$archive" --strip-components 1 -C "$out/source"
cd "$out/source"
patch -s -p1 < "$here/security-dependencies.patch"
printf '%s  %s\n' bb9eaa57d98bd0fefc867637afdd03a5b73e6c7e59f4932f8ef7e524525e4435 go.mod \
    6a1daa423ffff99d50365176ba93d2b83f6484eb43a04475df0003700d813561 go.sum | shasum -a 256 -c -
env -i PATH="$PATH" HOME="$HOME" GOMAXPROCS=2 GOMEMLIMIT=2300MiB GOTOOLCHAIN=local GOWORK=off GOENV=off \
    GOCACHE="$out/gocache" GOMODCACHE="$modules" GOPROXY=off GOSUMDB=off GOOS=linux GOARCH=amd64 CGO_ENABLED=0 \
    "$go" build -p=2 -mod=readonly -trimpath -buildvcs=false \
    -ldflags='-s -w -X github.com/opentofu/opentofu/version.dev=no' -o "$out/tofu" ./cmd/tofu
cp LICENSE "$out/opentofu.LICENSE"
"$go" version -m "$out/tofu" > "$out/build-info.txt"
(cd "$out" && shasum -a 256 tofu opentofu.LICENSE > SHA256SUMS)
