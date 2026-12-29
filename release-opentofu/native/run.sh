#!/bin/bash
# Invoked by the same rootless worker wrapper as TF-064 on a disposable VM.
set -Eeuo pipefail
umask 022
mode=${1:-native}
[[ $# -le 1 && ( $mode == native || $mode == catalog ) ]]
base=/var/tmp/tf024
source "$base/tools/preflight.sh"
source "$base/tools/base-image.sh"
trap 'status=$?; step "opentofu-command-failed-line-$LINENO-exit-$status"' ERR
step opentofu-native
check_isolation
check_driver
check_snapshotter
[[ "$(uname -sm)" == 'Linux x86_64' && "$(docker version --format '{{.Server.Arch}}')" == amd64 ]]
[[ -z "$(docker ps -aq)$(docker image ls -aq)" ]]
[[ "${BUILD_INDEX:-}" =~ ^[12]$ && "${PAIR_ID:-}" =~ ^[0-9]+$ ]]
cd "$base"
sha256sum -c inputs.sha256
sha256sum -c base-transfer.sha256
r="$base/work/_004"
mkdir "$r"
mkdir "$r/bin" "$r/proof"
for image in alpine debian; do
    step "opentofu-base-import-$image"
    tag="opentofu-native:$image"
    expected=$(cat "$base/$image.config.sha256")
    [[ "$expected" =~ ^[a-f0-9]{64}$ ]]
    docker load -i "$base/$image.tar"
    [[ $(docker image inspect "$tag" --format '{{.Os}}/{{.Architecture}}') == linux/amd64 ]]
    docker save --platform linux/amd64 -o "$r/$image-imported.tar" "$tag"
    [[ $(base_config_sha256 "$r/$image-imported.tar") == "$expected" ]]
    rm -- "$r/$image-imported.tar"
done
step opentofu-compile
compile_stderr=$(mktemp "$r/compile-stderr.XXXXXXXX.log")
if docker run --rm -i --pull never --platform linux/amd64 --network none --cap-drop ALL \
    --security-opt no-new-privileges --security-opt 'apparmor=&tf055-build' \
    -e GOTOOLCHAIN=local -e GOWORK=off -e GOENV=off -e CGO_ENABLED=0 -e GOMAXPROCS=2 \
    -e GOCACHE=/tmp/go-cache -e GOMODCACHE=/tmp/modules -e GOSUMDB=off \
    -e GOPROXY=file:///input/modules/cache/download \
    -v "$base:/input:ro" -v "$r/bin:/output" opentofu-native:debian bash -se 2>"$compile_stderr" <<'COMPILE'
set -o pipefail
printf '%s\n' tf024-step-opentofu-compile-container-entered
grep -Exq '(tf055-build//&tf055-worker|tf055-worker//&tf055-build) \(enforce\)' /proc/self/attr/current
printf '%s\n' tf024-step-opentofu-compile-apparmor-enforced
export PATH=/input/tools/go/bin:$PATH
go version | grep -Fx 'go version go1.27.5 linux/amd64'
printf '%s\n' tf024-step-opentofu-compile-go-ready
for module in tofu terraform-provider-local terraform-provider-random terraform-provider-kubernetes; do
    printf 'tf024-step-opentofu-compile-%s\n' "$module"
    cd "/input/sources/$module"
    target=.
    flags="-X github.com/hashicorp/terraform/version.dev=no"
    if [[ "$module" == tofu ]]; then
        target=./cmd/tofu
        flags="-s -w -X github.com/opentofu/opentofu/version.dev=no"
    fi
    go mod verify
    go build -p 2 -buildvcs=false -trimpath -mod=readonly -ldflags="$flags" -o "/output/$module" "$target"
    if [[ "$module" == terraform-provider-kubernetes ]]; then
        go test -p 2 -mod=readonly -count=1 ./manifest/openapi
    fi
done
COMPILE
then
    rm -- "$compile_stderr"
else
    status=$?
    step "opentofu-compile-exit-$status"
    rootless_diagnostics "$compile_stderr" || true
    rm -f -- "$compile_stderr"
    # Report only fixed paths and metadata from the public pinned inputs.
    stat -Lc 'tf024-daemon-diag compiler mode=%a uid=%u gid=%g' "$base/tools/go/bin/go" >&2 || true
    for path in "$base/tools/go/bin/go" "$r/bin" "$HOME"; do
        options=$(findmnt --noheadings --output VFS-OPTIONS --target "$path" 2>/dev/null) || continue
        [[ $options =~ ^[a-z0-9_,=-]+$ ]] || continue
        printf 'tf024-daemon-diag mount %s %s\n' "$path" "$options" >&2
    done
    docker image inspect opentofu-native:debian --format 'tf024-daemon-diag build-image {{.Os}}/{{.Architecture}} user={{json .Config.User}}' >&2 || true
    rootless_diagnostics "$HOME/engine.log" || true
    exit "$status"
fi
(cd "$r"; awk '$2 ~ /^bin\/terraform-provider-(local|random|kubernetes)$/ {print}' "$base/provider-binaries.sha256" | sha256sum -c -)

step opentofu-offline-oci
python3 "$base/make-context.py" "$base" "$r"
epoch=$(cat "$base/source-date-epoch")
[[ "$epoch" =~ ^[0-9]{10}$ ]]
export SOURCE_DATE_EPOCH=$epoch
for profile in standard tf014; do
    docker buildx build --builder default --no-cache --network none --platform linux/amd64 \
        --provenance=false --sbom=false --build-arg "SOURCE_DATE_EPOCH=$epoch" --build-arg "PROFILE=$profile" \
        --output "type=oci,dest=$r/$profile.tar,rewrite-timestamp=true" "$r/$profile"
done
step opentofu-trivy
cp -R "$base/db" "$r/trivy-cache"
export TRIVY_CACHE_DIR="$r/trivy-cache" TRIVY_SKIP_VERSION_CHECK=true
python3 - "$TRIVY_CACHE_DIR/db/metadata.json" <<'PY'
import datetime,json,sys
p=json.load(open(sys.argv[1]))
now=datetime.datetime.now(datetime.timezone.utc)
updated,expires=map(lambda name:datetime.datetime.fromisoformat(p[name]), ("UpdatedAt","NextUpdate"))
assert p["Version"]==2 and updated <= now < expires and now-updated < datetime.timedelta(hours=24)
PY
for profile in standard tf014; do
    step "opentofu-trivy-$profile"
    layout="$r/$profile-layout"
    python3 "$base/prove.py" unpack-oci "$r/$profile.tar" "$profile" "$layout"
    mkdir "$r/proof/$profile"
    trivy="$base/tools/trivy"
    # Exclude all network analyzers in the worker and require explicit targets.
    flags=(--offline-scan --skip-db-update --skip-java-db-update --scanners vuln --format json)
    "$trivy" image "${flags[@]}" --parallel 1 --input "$layout" --output "$r/proof/$profile/image.json"
    case "$profile" in standard) providers=(local random);; tf014) providers=(kubernetes);; esac
    mkdir "$r/$profile-binaries"
    for provider in "${providers[@]}"; do
        unzip -p "$r/$profile/mirror/registry.opentofu.org/hashicorp/$provider/"*.zip "terraform-provider-${provider}_v*" > "$r/$profile-binaries/terraform-provider-$provider"
        chmod 0500 "$r/$profile-binaries/terraform-provider-$provider"
    done
    "$trivy" rootfs "${flags[@]}" --parallel 1 "$r/$profile-binaries" --output "$r/proof/$profile/providers.json"
    for target in image providers; do
        stem="$r/proof/$profile/$target"
        "$trivy" convert -f cyclonedx -o "$stem.cdx.json" "$stem.json"
        GOMAXPROCS=1 "$trivy" sbom "${flags[@]}" --output "$stem.rescan.json" "$stem.cdx.json"
    done
    rm -r -- "$layout"
done
step opentofu-proof
python3 "$base/prove.py" "$base" "$r" "$BUILD_INDEX" "$PAIR_ID"

if [[ $mode == native ]]; then
    step opentofu-seal-native
    bash "$base/tools/seal-native.sh" "$r" "$base/transport.pem"
else
    step opentofu-catalog-export
    for profile in standard tf014; do
        manifest=$(tar -xOf "$r/$profile.tar" index.json | jq -er '.manifests[0].digest')
        tag="jumptotech/lab-opentofu:catalog-$profile"
        docker load -i "$r/$profile.tar"
        docker tag "$manifest" "$tag"
        docker save -o "$r/catalog-$profile.tar" "$tag"
    done
fi
