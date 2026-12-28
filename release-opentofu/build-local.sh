#!/bin/bash
# Run only against local Docker Desktop. The public input directory contains
# the official signed release files and no credentials.
set -euo pipefail
umask 077
[[ $# == 2 || $# == 3 ]] || {
    echo 'usage: build-local.sh UPSTREAM_DIRECTORY BUILD_DIRECTORY [REMEDIATED_CLI_DIRECTORY]' >&2
    exit 2
}
here=$(cd "$(dirname "$0")" && pwd -P)
upstream=$(cd "$1" && pwd -P)
stage=$(cd "$2" && pwd -P)
docker_local() { docker --context desktop-linux "$@"; }
[[ "$(docker_local context inspect desktop-linux --format '{{.Endpoints.docker.Host}}')" == "unix://$HOME/.docker/run/docker.sock" ]]
[[ "$stage" != "$upstream" ]]
archive=tofu_1.13.14_linux_amd64.zip
sums=tofu_1.13.14_SHA256SUMS
fingerprint=E3E6E43D84CB852EADB0051D0C0AF313E5FD9F80
docker_local run --rm --pull never --network none --cpus=1 --memory=128m \
    --entrypoint sh -v "$upstream:/verified:ro" jtt-tf-preview-o0ck9d-api:latest -ec '
    cd /verified
    gpgv --status-fd 1 --keyring /verified/opentofu.gpg "$1.gpgsig" "$1"
' sh "$sums" | tee "$stage/signature.log"
awk -v fp="$fingerprint" '$2=="VALIDSIG" && ($3==fp || $NF==fp){ok=1} END{exit !ok}' "$stage/signature.log"
(
    cd "$upstream"
    awk -v file="$archive" '$2==file{print; total++} END{if(total!=1) exit 1}' "$sums" | shasum -a 256 -c -
    printf '%s  %s\n' 0d0db2d476be176904cb4f3052560ee9ca2c85cf6c8d707186988ffd4ef18bea "$archive" | shasum -a 256 -c -
    unzip -p "$archive" tofu > "$stage/tofu"
    unzip -p "$archive" LICENSE > "$stage/opentofu.LICENSE"
)
cp "$here/cli.tofurc" "$stage/cli.tofurc"
printf '%s\n' '*' '!tofu' '!opentofu.LICENSE' '!cli.tofurc' > "$stage/.dockerignore"
variant=local
cli_build=upstream
if [[ $# == 3 ]]; then
    patched=$(cd "$3" && pwd -P)
    [[ "$patched" != "$stage" ]]
    (
        cd "$patched"
        shasum -a 256 -c SHA256SUMS
        for dep in \
            'github.com/go-jose/go-jose/v4 v4.1.6' 'github.com/klauspost/compress v1.20.2' \
            'golang.org/x/mod v0.42.0' 'golang.org/x/net v0.64.0' 'google.golang.org/grpc v1.83.2' \
            'go.opentelemetry.io/otel/sdk v1.47.0' 'go.opentelemetry.io/otel/sdk/log v1.47.0' \
            'go.opentelemetry.io/otel/trace v1.47.0'; do
            awk -v pinned="$dep" '$1=="dep" && $2" "$3==pinned{ok=1} END{exit !ok}' build-info.txt
        done
    )
    cp "$patched/tofu" "$patched/opentofu.LICENSE" "$stage/"
    variant=security-2
    cli_build=jtt-security-2
fi
for profile in standard tf014; do
    case "$profile" in
        standard) expected=sha256:0048929223ae0a795f6c3326926ac36b3310f8e45ad1108e049d78f06e52741e ;;
        tf014) expected=sha256:33c2d5d8188c9f120ba38fd48fb9d8bc2c84468fe7d8cc24ce6d84fcd12525d9 ;;
    esac
    base=jumptotech/lab-terraform:tf067-local-$profile
    tag=jumptotech/lab-opentofu:1.13.14-$variant-$profile
    test "$(docker_local image inspect "$base" --format '{{.Id}} {{.Os}}/{{.Architecture}}')" = "$expected linux/amd64"
    docker_local build --platform linux/amd64 --network none --pull=false -f "$here/Dockerfile" \
        --build-arg "VERIFIED_BASE=$base" --build-arg "PROFILE=$profile" --build-arg "CLI_BUILD=$cli_build" -t "$tag" "$stage"
    docker_local image inspect "$tag" --format '{{.Id}} {{.Os}}/{{.Architecture}}' > "$stage/$profile.image-id.txt"
done
