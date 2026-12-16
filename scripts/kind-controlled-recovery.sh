#!/usr/bin/env bash
#
# Start the existing kind node, then reapply and verify firewall rules
# against it, as one serialized recovery operation — never
# kind recovery alone, which would leave rules bound to an interface kind
# just replaced.
#
#   scripts/kind-controlled-recovery.sh
#   ExecStart= of infrastructure/systemd/jtt-kind-recovery.service.d/10-controlled-recovery.conf,
#   replacing whatever this unit ran before (see that drop-in's comment: this
#   script is deliberately the ONLY thing the unit runs now, not an addition
#   to an existing autonomous trigger).
#
# `docker start`, never `scripts/cluster-up.sh` or `kind create cluster`:
# this is a RECOVERY path for an existing node, not a bootstrap path. It
# preserves the container exactly as it stands — `docker start` on a
# container that is already running is a harmless no-op, and on a stopped
# one resumes the same container and its disk state rather than deleting and
# recreating a cluster. A missing container (never created, or actually
# deleted) is refused rather than silently provisioned a new one: that is a
# different operation with different consequences, and not this script's to
# perform.
#
# Never calls `systemctl restart` on jtt-kind-firewall.service. That unit
# requires and runs after THIS unit (jtt-kind-recovery.service — verified
# host fact), so a synchronous `systemctl restart --wait` issued from inside
# this script, while systemd still considers jtt-kind-recovery.service to be
# "activating" (its ExecStart, this script, has not exited yet), deadlocks:
# systemd cannot start or restart jtt-kind-firewall.service until
# jtt-kind-recovery.service is "active", and that transition happens only
# when this script's ExecStart exits — which does not happen while it is
# itself blocked on `--wait` for a job systemd will not even schedule yet.
# Reapplying the firewall here instead calls the underlying script directly
# — /usr/local/sbin/jtt-kind-firewall, the exact ExecStart that unit itself
# runs — entirely outside systemd's job queue, so there is nothing to
# deadlock against.
#
# For the same reason, verification mid-recovery is NOT
# scripts/wait-for-security-ready.sh (which requires jtt-kind-firewall.
# service to be active — a precondition recovery itself is what satisfies,
# so requiring it here is unsatisfiable by construction). It is
# scripts/verify-kind-recovery-rules.sh, which checks the identical kernel
# rules and probes but only requires jtt-host-firewall.service active. The
# normal startup path (compose-guard-start.sh) is untouched and still
# requires both units via wait-for-security-ready.sh.
#
# Explicit repository path: installed to /usr/local/bin (see
# scripts/harden-production-host.sh step 4), so resolving the repo root
# relative to this script's own location would resolve to /usr/local, not
# the checkout at /srv/jumptotech-labs. JTT_REPO_ROOT overrides for tests.
#
# Inserts destination-subnet DROP rules at position 2 in DOCKER-USER,
# preserving the metadata DROP at position 1 in each address family.
# Existing rules must be recorded and verified in the kernel.
#
# Record intent before insertion so an interrupted attempt can be retried.
# Refuse stale records and unsupported network topologies.
# Cleanup failures preserve the record and prevent readiness.
#
# This is not complete workload isolation: same-node traffic, outbound
# traffic and already-running workloads require separate protection.
# Partial cleanup can remove one family's lockout before another fails.
# Keep student admission closed during maintenance and recovery.
#
# `flock` serializes concurrent invocations (a watchdog firing twice, or a
# human running this by hand while the watchdog also fires) onto one real
# attempt at a time — never two half-finished recoveries racing each other's
# firewall state.
#
# Exit: 0 recovered and verified · 1 refused (marker absent/removed) · 2 usage.
set -Eeuo pipefail

repo=${JTT_REPO_ROOT:-/srv/jumptotech-labs}
[ -d "$repo" ] || { echo "kind-controlled-recovery: REFUSED: repository root '$repo' does not exist (set JTT_REPO_ROOT)" >&2; exit 1; }

lock_file=${JTT_KIND_RECOVERY_LOCK:-/run/lock/jtt-kind-recovery.lock}
marker=${JTT_KIND_READY_MARKER:-/run/jtt/kind-ready}
lockout_record=${JTT_KIND_LOCKOUT_RECORD:-/run/jtt/kind-recovery-lockout.record}
docker_cmd=${JTT_DOCKER_CMD:-docker}
iptables=${JTT_IPTABLES_CMD:-iptables}
ip6tables=${JTT_IP6TABLES_CMD:-ip6tables}
kind_container=${JTT_KIND_CONTAINER:-jumptotech-labs-control-plane}
kind_network=${JTT_KIND_NETWORK:-kind}
kind_firewall_script=${JTT_KIND_FIREWALL_SCRIPT:-/usr/local/sbin/jtt-kind-firewall}
security_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)

if [ "$security_dir" = /usr/local/bin ]; then
  security_dir=/usr/local/lib/jumptotech
fi

verify_script=${JTT_VERIFY_KIND_RECOVERY_RULES:-"$security_dir/verify-kind-recovery-rules.sh"}
lockout_comment=jtt-kind-recovery-lockout

[ $# -eq 0 ] || { echo "usage: $0 (no arguments)" >&2; exit 2; }

log() { printf '%s kind-controlled-recovery: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

# Every configured subnet of $kind_network, one per line, whichever address
# families are actually present (kind's own Docker network may be IPv4-only;
# nothing is assumed about which).
kind_subnets() {
  "$docker_cmd" network inspect "$kind_network" \
    --format '{{range .IPAM.Config}}{{.Subnet}}{{"\n"}}{{end}}' 2>/dev/null
}

verify_metadata_first() {
  local cmd=$1 expected rules first

  if [ "$cmd" = "$ip6tables" ]; then
    expected="-A DOCKER-USER -d fd00:ec2::254/128 -j DROP"
  else
    expected="-A DOCKER-USER -d 169.254.169.254/32 -j DROP"
  fi

  rules=$("$cmd" -S DOCKER-USER) || return 1

  first=$(printf '%s\n' "$rules" |
    awk '/^-A DOCKER-USER / && !seen {print; seen=1}')

  if [ "$first" != "$expected" ]; then
    log "REFUSED: metadata DROP is not first in $cmd DOCKER-USER"
    return 1
  fi
}

verify_lockout_position() {
  local cmd=$1 subnet=$2 rules second expected canonical

  rules=$("$cmd" -S DOCKER-USER) || return 1

  second=$(printf '%s\n' "$rules" |
    awk '/^-A DOCKER-USER / {n++; if (n==2) print}')

  expected="-A DOCKER-USER -d $subnet -j DROP -m comment --comment $lockout_comment"

  canonical="-A DOCKER-USER -d $subnet -m comment --comment $lockout_comment -j DROP"

  if [ "$second" != "$expected" ] && \
     [ "$second" != "$canonical" ]; then
    log "REFUSED: recovery lockout is not second in $cmd DOCKER-USER"
    return 1
  fi
}

enforce_lockout() {
  local subnet cmd subnets rc entry recorded expected_entries=""
  local v4=0 v6=0

  if ! subnets=$(kind_subnets); then
    log "REFUSED: cannot inspect kind network"
    return 1
  fi

  # Validate topology before changing any firewall rule.
  while IFS= read -r subnet; do
    [ -n "$subnet" ] || continue

    case "$subnet" in
      *:*) v6=$((v6 + 1)) ;;
      *)   v4=$((v4 + 1)) ;;
    esac
  done <<< "$subnets"

  if [ "$v4" -ne 1 ] || [ "$v6" -gt 1 ]; then
    log "REFUSED: unsupported kind subnet topology (IPv4=$v4 IPv6=$v6)"
    return 1
  fi

  # Validate recorded ownership against the current topology.
  while IFS= read -r subnet; do
    [ -n "$subnet" ] || continue
    case "$subnet" in
      *:*) cmd=$ip6tables ;;
      *)   cmd=$iptables ;;
    esac

    entry=$(printf '%s\t%s' "$cmd" "$subnet")
    expected_entries+="$entry"$'\n'
  done <<< "$subnets"

  if [ -f "$lockout_record" ]; then
    while IFS= read -r recorded || [ -n "$recorded" ]; do
      if [ -z "$recorded" ] || \
         ! grep -Fxq -- "$recorded" <<< "$expected_entries"; then
        log "REFUSED: stale or invalid recovery lockout record"
        return 1
      fi
    done <"$lockout_record"
  fi

  verify_metadata_first "$iptables" || return 1
  verify_metadata_first "$ip6tables" || return 1

  mkdir -p "$(dirname "$lockout_record")"
  touch "$lockout_record"

  while IFS= read -r subnet; do
    [ -n "$subnet" ] || continue

    case "$subnet" in
      *:*) cmd=$ip6tables ;;
      *)   cmd=$iptables ;;
    esac

    entry=$(printf '%s\t%s' "$cmd" "$subnet")

    if "$cmd" -C DOCKER-USER -d "$subnet" -j DROP -m comment --comment "$lockout_comment"; then
      if ! grep -Fxq -- "$entry" "$lockout_record"; then
        log "REFUSED: unrecorded recovery lockout for $subnet"
        return 1
      fi

      verify_lockout_position "$cmd" "$subnet" || return 1
      log "existing recorded lockout verified in kernel: $subnet"
      continue
    else
      rc=$?
      if [ "$rc" -ne 1 ]; then
        log "REFUSED: firewall rule check failed (exit=$rc)"
        return 1
      fi
    fi

    # Record intent BEFORE changing the kernel.
    if ! grep -Fxq -- "$entry" "$lockout_record"; then
      printf '%s\n' "$entry" >>"$lockout_record" || return 1
    else
      log "recorded lockout missing from kernel: $subnet — restoring"
    fi

    "$cmd" -I DOCKER-USER 2 -d "$subnet" -j DROP -m comment --comment "$lockout_comment" || return 1

    "$cmd" -C DOCKER-USER -d "$subnet" -j DROP -m comment --comment "$lockout_comment" || return 1

    verify_lockout_position "$cmd" "$subnet" || return 1

    log "enforced recorded recovery lockout: $subnet"
  done <<< "$subnets"
}


clear_lockout() {
  [ -s "$lockout_record" ] || { rm -f "$lockout_record"; return 0; }
  local cmd subnet
  while IFS=$'\t' read -r cmd subnet; do
    [ -n "$cmd" ] && [ -n "$subnet" ] || continue
    if ! "$cmd" -D DOCKER-USER -d "$subnet" -j DROP -m comment --comment "$lockout_comment"; then
      log "REFUSED: could not remove recovery lockout for $subnet"
      return 1
    fi
  done <"$lockout_record"
  rm -f "$lockout_record" || return 1
  log "lifted the recovery-window lockout (removed exactly what was inserted)"
}

recover() {
  log "marking kind not-ready for the duration of recovery"
  mkdir -p "$(dirname "$marker")"
  rm -f "$marker"

  log "enforcing a kernel-level lockout (IPv4+IPv6, not just the marker) before touching kind"
  enforce_lockout

  log "starting the existing kind node (docker start — never recreated, state preserved)"
  "$docker_cmd" start "$kind_container" \
    || { log "kind container '$kind_container' could not be started (missing, or docker start failed) — refusing to create a new one"; exit 1; }

  log "reapplying kind firewall rules directly against the kind interface — never via systemctl (see header: that deadlocks against this unit's own dependency ordering)"
  "$kind_firewall_script"

  log "waiting for Kubernetes Node Ready"

  "$docker_cmd" exec "$kind_container" kubectl \
    --kubeconfig=/etc/kubernetes/admin.conf \
    --request-timeout=20s \
    wait --for=condition=Ready \
    "node/$kind_container" --timeout=120s \
    || {
      log "REFUSED: Kubernetes node did not become Ready"
      return 1
    }

  log "Kubernetes Node Ready verified"

  log "verifying the reapplied rules actually block what they must (recovery-internal check — never requires jtt-kind-firewall.service active, see header)"
  "$verify_script"

  clear_lockout || return 1

  mkdir -p "$(dirname "$marker")"
  : >"$marker"
  log "kind recovered and verified — marked ready"
}

mkdir -p "$(dirname "$lock_file")"
exec 9>"$lock_file"
if ! flock -n 9; then
  log "another recovery is already in progress — waiting for it instead of racing it"
  flock 9
  log "the other recovery finished; checking whether it already succeeded"
  if [ -e "$marker" ]; then
    log "already ready from that run — nothing further to do"
    exit 0
  fi
fi

recover
