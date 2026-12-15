#!/usr/bin/env bash
#
# Fails closed unless the host's IPv4/IPv6 firewall protection is both
# reported active by systemd AND actually loaded in the kernel — the two are
# different claims. A unit can exit 0 (and, for a oneshot with
# RemainAfterExit=yes, stay "active" indefinitely) without its rules still
# being present: a later `iptables -F`, a kind recreation that rebuilds the
# bridge the rules targeted, or a unit that silently no-oped would all leave
# systemd reporting success while the kernel enforces nothing.
#
#   scripts/wait-for-security-ready.sh
#
# Called by compose-guard-start.sh before `prod up -d` — the NORMAL startup
# gate, which requires BOTH jtt-host-firewall.service and
# jtt-kind-firewall.service to be active. kind-controlled-recovery.sh does
# NOT call this script for its own internal verification: jtt-kind-firewall.
# service requires and runs after jtt-kind-recovery.service itself, so
# requiring it active from *inside* a recovery would be requiring a
# precondition that recovery is what makes true — see
# scripts/verify-kind-recovery-rules.sh, the separate path recovery uses
# instead, which checks the same kernel rules and probes without that
# circular requirement.
#
# The actual rule/probe checks (kernel state, not systemd state) live in
# scripts/lib/security-rules-check.sh, shared with
# verify-kind-recovery-rules.sh so the two paths can never drift apart on
# what "the rules are correct" means — only on which units must be active
# first.
#
# Exit: 0 verified ready · 1 not ready (refused, logged why) · 2 usage error.
set -Eeuo pipefail

lib_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)

# Support invocation through the installed /usr/local/bin symlink.
if [ "$lib_dir" = /usr/local/bin ]; then
  lib_dir=/usr/local/lib/jumptotech
fi
# shellcheck source=scripts/lib/security-rules-check.sh
. "$lib_dir/lib/security-rules-check.sh"

systemctl=${JTT_SYSTEMCTL:-systemctl}
iptables=${JTT_IPTABLES_CMD:-iptables}
docker_cmd=${JTT_DOCKER_CMD:-docker}
kind_container=${JTT_KIND_CONTAINER:-jumptotech-labs-control-plane}
metadata_host=${JTT_METADATA_IP:-169.254.169.254}
metadata_port=${JTT_METADATA_PORT:-80}
kubelet_port=${JTT_KUBELET_PORT:-10250}
# Positive control: proves the exec+probe path itself can reach something
# inside the protected node, so a metadata/kubelet FAIL below is the
# firewall, not a broken exec or probe. The kind node's own API server is
# used instead of sshd (disabled on this host, so port 22 cannot serve as a
# signal) — it is guaranteed listening by the time this script can even be
# reached, per the dependency chain above.
control_host=${JTT_PROBE_CONTROL_HOST:-127.0.0.1}
control_port=${JTT_PROBE_CONTROL_PORT:-6443}

log() { printf '%s wait-for-security-ready: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
refuse() { log "REFUSED: $*"; exit 1; }

[ $# -eq 0 ] || { echo "usage: $0 (no arguments)" >&2; exit 2; }

for unit in jtt-host-firewall.service jtt-kind-firewall.service; do
  "$systemctl" is-active --quiet "$unit" || refuse "$unit is not active"
done

jtt_verify_kernel_security_rules

log "security-ready: host+kind firewall units active, DOCKER-USER blocks $metadata_host (first rule), kubelet $kubelet_port DROP present and first in INPUT (v4+v6) inside $kind_container, probe controls agree"
