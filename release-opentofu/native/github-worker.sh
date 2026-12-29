#!/bin/bash
# This entry point prepares an ephemeral GitHub VM, never an operator host.
set -euo pipefail
umask 022
mode=${1:-native}
[[ $# -le 1 && ( $mode == native || ( $mode == catalog && ${GITHUB_JOB:-} == catalog-runtime ) ) ]]
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted &&
   "${RUNNER_OS:-}" == Linux && "${RUNNER_ARCH:-}" == X64 &&
   "$(uname -sm)" == 'Linux x86_64' && "${SLOT_INDEX:-}" =~ ^[12]$ &&
   "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${APPROVED_HEAD:-}" =~ ^[0-9a-f]{40}$ ]]
here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(cd "$here/../.." && pwd -P)
source "$here/pins.sh"
[[ "$(git -C "$repo" rev-parse HEAD)" == "$APPROVED_HEAD" ]]
git -C "$repo" diff --quiet HEAD --
[[ ! -e /var/tmp/tf024 && ! -L /var/tmp/tf024 && ! -e /run/tf024 ]]
! getent passwd tfbuild >/dev/null
[[ -z "$(find /proc/sys/fs/binfmt_misc -maxdepth 1 -iname '*qemu*' -print)" ]]

if ! command -v newuidmap >/dev/null || ! command -v apparmor_parser >/dev/null; then
    sudo -n apt-get update -q
    sudo -n apt-get install -y --no-install-recommends uidmap apparmor
fi
command -v dockerd >/dev/null
command -v docker >/dev/null
command -v containerd >/dev/null
command -v runc >/dev/null
uname -sr
docker --version
dockerd --version
containerd --version
runc --version
stage="$RUNNER_TEMP/opentofu-native-${SLOT_INDEX}"
bash "$here/stage-public.sh" "$stage" "${DB_DIGEST:?}" "${DB_BYTES:?}"
if [[ $mode == native ]]; then
    [[ "${RUNNER_NAME:-}" =~ ^GitHub\ Actions\ [0-9]+$ ]]
    bash "$here/tools/transport-cert.sh" "$stage/transport.pem"
    chmod 0644 "$stage/transport.pem"
fi
tree=$(git -C "$repo" rev-parse 'HEAD^{tree}')
printf '%s\n' "$APPROVED_HEAD" "$tree" > "$stage/revision"
printf '%s\n' "$SOURCE_EPOCH" > "$stage/source-date-epoch"
sudo -n mv "$stage" /var/tmp/tf024
sudo -n chown -R root:root /var/tmp/tf024
sudo -n chmod 0755 /var/tmp/tf024

# Same user, namespace, AppArmor and rootless admission controls as TF-064.
sudo -n systemctl mask --now docker.socket docker.service containerd.service
sudo -n bash -c 'cd /var/tmp/tf024 && bash tools/install-rootlesskit.sh'
sudo -n useradd --create-home --shell /usr/sbin/nologin --user-group tfbuild
for file in /etc/subuid /etc/subgid; do
    awk -F: '$1=="tfbuild" && $3>=65536 {ok=1} END {exit !ok}' "$file"
done
test "$(id -Gn tfbuild)" = tfbuild
sudo -n install -d -m 0700 -o tfbuild -g tfbuild /var/tmp/tf024/work
sudo -n cp /var/tmp/tf024/tools/{preflight.sh,isolate.sh} /var/tmp/tf024/
sudo -n iptables -I OUTPUT -m owner --uid-owner tfbuild -j REJECT
trap 'sudo -n iptables -D OUTPUT -m owner --uid-owner tfbuild -j REJECT' EXIT

started=$(date +%s)
set +e
sudo -n systemd-run --unit="opentofu-native-$SLOT_INDEX" --quiet --wait --collect --service-type=exec \
    -p User=tfbuild -p Group=tfbuild -p RuntimeDirectory=tf024 -p RuntimeDirectoryMode=0700 \
    -p RuntimeDirectoryPreserve=no -p PrivateIPC=yes -p TemporaryFileSystem=/dev/shm:rw,mode=1777 \
    -p PrivateNetwork=yes -p ProtectSystem=strict -p TemporaryFileSystem=/tmp:rw,mode=1777 \
    -p AppArmorProfile=tf055-worker -p ReadOnlyPaths=/sys \
    -p 'ReadWritePaths=/home/tfbuild /var/tmp/tf024/work /run/tf024' \
    -p 'InaccessiblePaths=-/dev/kmsg -/run/containerd -/run/docker.sock -/var/lib/cloud -/root -/home/runner -/run/dbus -/run/systemd/private' \
    -p KillMode=control-group -p RuntimeMaxSec=2100 -p TimeoutStopSec=15 \
    /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin "BUILD_INDEX=$SLOT_INDEX" "PAIR_ID=$GITHUB_RUN_ID" bash /var/tmp/tf024/isolate.sh build "$mode"
status=$?
set -e
if ((status != 0)); then
    sudo -n journalctl --no-pager -u "opentofu-native-$SLOT_INDEX.service" -o cat \
        -g '^tf024-(step-[a-z0-9-]+$|(daemon|driver)-diag )' -n 90 || true
    sudo -n journalctl --no-pager -k --since "@$started" -o cat \
        -g 'apparmor="DENIED".*profile="[^"]*tf055-(build|worker)[^"]*"' -n 20 |
        grep -oE '(operation|class|info|profile|comm|requested_mask|denied_mask)="[[:alnum:] _./&()-]{1,80}"|error=-[0-9]+' || true
    exit "$status"
fi
! pgrep -u tfbuild >/dev/null
test ! -e /run/tf024
# Public outputs contain only evidence hashes and GitHub runner metadata.
sudo -n journalctl --sync
receipt=$(sudo -n journalctl --quiet --no-pager -u "opentofu-native-$SLOT_INDEX.service" \
    --since "@$started" -o json --output-fields=MESSAGE |
    python3 -B "$here/read-receipt.py" journal "$APPROVED_HEAD" "$tree" "$GITHUB_RUN_ID" "$SLOT_INDEX")
jq -e --arg sha "$APPROVED_HEAD" --arg run "$GITHUB_RUN_ID" --argjson slot "$SLOT_INDEX" \
    '.schema==2 and .candidate==$sha and .run==$run and .slot==$slot and .platform=="linux/amd64" and
     .vulnerabilities==0 and (.boot_sha256 | strings | test("^[a-f0-9]{64}$"))' \
    >/dev/null <<< "$receipt"
if [[ $mode == native ]]; then
    runner_boot=$(PYTHONPATH="$here" python3 -B -c 'from pathlib import Path; from prove import boot_receipt; import sys; print(boot_receipt(sys.argv[1], Path("/proc/sys/kernel/random/boot_id").read_text().rstrip("\n")))' "$GITHUB_RUN_ID")
    [[ $(jq -er '.boot_sha256' <<< "$receipt") == "$runner_boot" ]]
    sealed=/var/tmp/tf024/work/_004/native.cms
    for item in /var/tmp/tf024/work /var/tmp/tf024/work/_004 "$sealed"; do
        ! sudo -n test -L "$item"
    done
    sudo -n test -f "$sealed"
    test ! -e "$RUNNER_TEMP/opentofu-native.cms"
    sudo -n install -m 0600 -o "$(id -u)" -g "$(id -g)" -- "$sealed" "$RUNNER_TEMP/opentofu-native.cms"
    [[ $(stat -c %s "$RUNNER_TEMP/opentofu-native.cms") -le 240000000 ]]
    transport_sha=$(sha256sum "$RUNNER_TEMP/opentofu-native.cms" | cut -d ' ' -f 1)
    receipt=$(jq -c --arg name "$RUNNER_NAME" --arg sha "$transport_sha" --arg cert "$NATIVE_OCI_CERT_SHA256" \
        '. + {runner_name:$name, transport_sha256:$sha, transport_certificate_sha256:$cert}' <<< "$receipt")
    printf 'receipt=%s\n' "$receipt" >> "$GITHUB_OUTPUT"
    printf '%s\n' "$receipt"
else
    # These images stay on the catalog job's VM. The offline worker has exited.
    sudo -n systemctl unmask docker.socket docker.service containerd.service
    sudo -n systemctl start docker.service
    for profile in standard tf014; do
        tag="jumptotech/lab-opentofu:catalog-$profile"
        archive="/var/tmp/tf024/work/_004/catalog-$profile.tar"
        config=$(jq -er --arg profile "$profile" '.images[$profile].config | select(test("^sha256:[a-f0-9]{64}$"))' <<< "$receipt")
        manifest=$(jq -er --arg profile "$profile" '.images[$profile].manifest | select(test("^sha256:[a-f0-9]{64}$"))' <<< "$receipt")
        sudo -n test -s "$archive"
        ! sudo -n test -L "$archive"
        sudo -n docker load -i "$archive"
        actual=$(sudo -n docker image inspect "$tag" --format '{{.Id}} {{.Os}}/{{.Architecture}}')
        [[ $actual == "$config linux/amd64" || $actual == "$manifest linux/amd64" ]]
    done
fi
