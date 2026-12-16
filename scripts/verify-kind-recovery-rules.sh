#!/usr/bin/env bash
#
# The verification kind-controlled-recovery.sh uses on ITSELF, mid-recovery.
# Checks the same kernel rules and functional probes as
# scripts/wait-for-security-ready.sh (shared via
# scripts/lib/security-rules-check.sh) but requires only
# jtt-host-firewall.service to be active — never jtt-kind-firewall.service.
#
# Why not the same requirement as the normal gate: jtt-kind-firewall.service
# requires and runs after jtt-kind-recovery.service (verified host fact), so
# while kind-controlled-recovery.sh's own ExecStart is still running,
# jtt-kind-recovery.service is "activating", not yet "active" — and
# jtt-kind-firewall.service cannot become active until it is. Requiring
# jtt-kind-firewall.service here would be requiring a precondition that
# finishing recovery is what makes true, which can never be satisfied from
# inside the thing that is supposed to satisfy it. The kernel rules
# themselves — reapplied directly by /usr/local/sbin/jtt-kind-firewall,
# called straight from kind-controlled-recovery.sh, never through systemd —
# are what this script actually proves are correct; jtt-kind-firewall.service
# merely being active, days later, means dockerd started and systemd
# proceeded to run it, which has no bearing on whether the rules it was
# supposed to install are the ones in the kernel right now.
#
# Never used for normal Compose startup: compose-guard-start.sh keeps
# requiring BOTH units active via wait-for-security-ready.sh, because by the
# time it runs, jtt-kind-firewall.service has had the chance to become
# active for real and there is no reason to accept less.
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
control_host=${JTT_PROBE_CONTROL_HOST:-127.0.0.1}
control_port=${JTT_PROBE_CONTROL_PORT:-6443}

log() { printf '%s verify-kind-recovery-rules: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
refuse() { log "REFUSED: $*"; exit 1; }

[ $# -eq 0 ] || { echo "usage: $0 (no arguments)" >&2; exit 2; }

"$systemctl" is-active --quiet jtt-host-firewall.service || refuse "jtt-host-firewall.service is not active"

jtt_verify_kernel_security_rules

log "kind-recovery-verified: host firewall unit active, DOCKER-USER blocks $metadata_host (first rule), kubelet $kubelet_port DROP present and first in INPUT (v4+v6) inside $kind_container, probe controls agree (jtt-kind-firewall.service not required active — see header)"
