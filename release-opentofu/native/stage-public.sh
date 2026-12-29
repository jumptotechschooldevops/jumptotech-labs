#!/bin/bash
# Networked staging, outside the isolated build. Uses only public pinned inputs.
set -euo pipefail
umask 022
[[ $# == 3 ]] || { echo 'usage: stage-public.sh NEW_DIRECTORY DB_LAYER_DIGEST DB_LAYER_BYTES' >&2; exit 2; }
here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(cd "$here/../.." && pwd -P)
source "$here/pins.sh"
source "$here/tools/base-image.sh"
out=$1
[[ "$out" == /* && "$2" =~ ^sha256:[0-9a-f]{64}$ && "$3" =~ ^[0-9]+$ ]] || exit 2
db_digest=$2 db_bytes=$3
mkdir "$out"
mkdir "$out"/{sources,modules,apk,tools,db}
fetch() {
    curl --proto '=https' --tlsv1.2 --retry 2 --connect-timeout 10 --max-time 120 -fsSL "$1" -o "$2"
}
check() {
    printf '%s  %s\n' "$1" "$2" | sha256sum -c -
}
fetch https://go.dev/dl/go1.27.5.linux-amd64.tar.gz "$out/go.tgz"
check "$GO_SHA" "$out/go.tgz"
tar -xzf "$out/go.tgz" -C "$out/tools"
go="$out/tools/go/bin/go"

release=https://github.com/opentofu/opentofu/releases/download/v1.13.14
for item in tofu_1.13.14_SHA256SUMS tofu_1.13.14_SHA256SUMS.gpgsig tofu_1.13.14_linux_amd64.zip; do
    fetch "$release/$item" "$out/$item"
done
fetch https://get.opentofu.org/opentofu.gpg "$out/opentofu.gpg"
gpgv --status-fd 1 --keyring "$out/opentofu.gpg" "$out/tofu_1.13.14_SHA256SUMS.gpgsig" \
    "$out/tofu_1.13.14_SHA256SUMS" > "$out/signature.log"
awk -v fp="$TOFU_KEY_FINGERPRINT" '$2=="VALIDSIG" && ($3==fp || $NF==fp){ok=1} END{exit !ok}' "$out/signature.log"
grep -Fx "$TOFU_ZIP_SHA  tofu_1.13.14_linux_amd64.zip" "$out/tofu_1.13.14_SHA256SUMS"
check "$TOFU_ZIP_SHA" "$out/tofu_1.13.14_linux_amd64.zip"
unzip -p "$out/tofu_1.13.14_linux_amd64.zip" tofu > "$out/official-tofu"
check "$TOFU_UPSTREAM_BINARY_SHA" "$out/official-tofu"
"$go" version -m "$out/official-tofu" | awk -v rev="$TOFU_REV" '$2=="vcs.revision="rev {ok=1} END{exit !ok}'
fetch https://codeload.github.com/opentofu/opentofu/tar.gz/refs/tags/v1.13.14 "$out/opentofu-src.tgz"
check "$TOFU_SOURCE_SHA" "$out/opentofu-src.tgz"
mkdir "$out/sources/tofu"
tar -xzf "$out/opentofu-src.tgz" --strip-components 1 -C "$out/sources/tofu"
(cd "$out/sources/tofu"; patch -s -p1 < "$repo/release-opentofu/security-dependencies.patch")
check "$TOFU_MOD_SHA" "$out/sources/tofu/go.mod"
check "$TOFU_SUM_SHA" "$out/sources/tofu/go.sum"
rm -f "$out/official-tofu" "$out/tofu_1.13.14_linux_amd64.zip"

export GOTOOLCHAIN=local GOWORK=off GOENV=off CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOMAXPROCS=2
export GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org GOMODCACHE="$out/modules"
prepare_go() (
    cd "$1"
    "$go" list -p 2 -mod=readonly -deps "${2:-.}" >/dev/null
    if [[ "${1##*/}" == terraform-provider-kubernetes ]]; then
        "$go" list -p 2 -mod=readonly -deps -test ./manifest/openapi >/dev/null
    fi
    "$go" mod verify
)
prepare_go "$out/sources/tofu" ./cmd/tofu

while read -r name tag commit tree; do
    case "$name" in
        terraform-provider-local|terraform-provider-random|terraform-provider-kubernetes) ;;
        *) continue ;;
    esac
    d="$out/sources/$name"
    mkdir "$d" "$out/.git-$name"
    git -C "$out/.git-$name" init -q
    git -C "$out/.git-$name" fetch --quiet --depth=1 "https://github.com/hashicorp/$name.git" "refs/tags/$tag"
    [[ "$(git -C "$out/.git-$name" rev-parse 'FETCH_HEAD^{commit}')" == "$commit" ]]
    [[ "$(git -C "$out/.git-$name" rev-parse 'FETCH_HEAD^{tree}')" == "$tree" ]]
    git -C "$out/.git-$name" archive --format=tar FETCH_HEAD | tar -xf - -C "$d"
    (cd "$d"; patch -s -p1 < "$repo/release-tf004/patches/$name.patch")
    if [[ "$name" == terraform-provider-kubernetes ]]; then
        (cd "$d"; patch -s -p1 < "$repo/release-tf004/patches/kin.patch")
        cp "$repo/release-tf005/openapi_test.go" "$d/manifest/openapi/tf005_test.go"
    fi
    prepare_go "$d"
done < "$repo/release-tf004/commits"

while read -r sha channel apk; do
    fetch "https://dl-cdn.alpinelinux.org/alpine/v3.24/$channel/x86_64/$apk" "$out/apk/$apk"
    check "$sha" "$out/apk/$apk"
done < "$repo/release-tf022/apk.lock"
public_base() {
    local type=$1 reference=$2
    local tag="opentofu-native:$type"
    sudo docker pull --platform linux/amd64 "$reference"
    sudo docker tag "$reference" "$tag"
    [[ $(sudo docker image inspect "$tag" --format '{{.Os}}/{{.Architecture}}') == linux/amd64 ]]
    sudo docker save --platform linux/amd64 "$tag" -o "$out/$type.tar"
    sudo chmod 0644 "$out/$type.tar"
    base_config_sha256 "$out/$type.tar" > "$out/$type.config.sha256"
}
public_base alpine "$ALPINE_REF"
public_base debian "$DEBIAN_REF"

fetch https://github.com/rootless-containers/rootlesskit/releases/download/v2.3.5/rootlesskit-x86_64.tar.gz "$out/rootlesskit.tgz"
fetch https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz "$out/trivy.tgz"
for name in rootlesskit trivy; do
    member=$(tar -tzf "$out/$name.tgz" | grep -E "^(\./)?$name$")
    tar -xOzf "$out/$name.tgz" "$member" > "$out/tools/$name"
    chmod 0755 "$out/tools/$name"
done
check "$ROOTLESSKIT_SHA" "$out/tools/rootlesskit"
check "$TRIVY_SHA" "$out/tools/trivy"
fetch "https://mirror.gcr.io/v2/aquasec/trivy-db/blobs/$db_digest" "$out/db.tgz"
[[ "$(stat -c%s "$out/db.tgz")" == "$db_bytes" ]]
check "${db_digest#sha256:}" "$out/db.tgz"
mkdir "$out/db/db"
for entry in metadata.json trivy.db; do
    member=$(tar -tzf "$out/db.tgz" | grep -E "^(\./)?$entry$")
    tar -xOzf "$out/db.tgz" "$member" > "$out/db/db/$entry"
done
printf '%s\n' "$db_digest" > "$out/db-layer"
cp "$here/tools/"* "$out/tools/"
cp "$here/Runtime.Dockerfile" "$out/Runtime.Dockerfile"
cp "$here/"{run.sh,make-context.py,prove.py} "$out/"
cp "$repo/release-opentofu/cli.tofurc" "$out/cli.tofurc"
cp "$repo/release-tf004/binaries.sha256" "$out/provider-binaries.sha256"
(
    cd "$out"
    sha256sum alpine.tar debian.tar > base-transfer.sha256
    sha256sum go.tgz opentofu-src.tgz tools/{trivy,rootlesskit} Runtime.Dockerfile cli.tofurc \
        sources/tofu/{go.mod,go.sum} db/db/trivy.db {alpine,debian}.config.sha256 apk/*.apk > inputs.sha256
)
