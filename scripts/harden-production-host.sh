#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Turns docs/runbooks/private-beta-deployment.md §4 steps 1 and 3 (daemon
# log/address-pool bounds, the DOCKER-USER metadata drop, sshd posture) from
# a manual checklist into one idempotent script. release-checklist.md rows
# A-8 and A-10 call these out as required, with no shipped script — this is
# that script. REQUIRES a real Linux host with systemd and iptables; refuses
# safely everywhere else (this is never run on the macOS dev machine).
#
#   sudo scripts/harden-production-host.sh              # apply, keep sshd as configured
#   sudo scripts/harden-production-host.sh --disable-sshd # also stop+disable sshd entirely
#
# This infra plan administers the host through SSM Session Manager
# (infrastructure/aws/iam.tf), not SSH — no security group rule opens port
# 22 at all. --disable-sshd is the *stronger* mitigation this affords over
# the runbook's SSH-based "key-only, bound to the public address": a
# service that is not running cannot be reached by a sandbox shell no
# matter what iptables says. It defaults to off because this script can be
# run against a host an operator still intends to reach some other way;
# make the call explicitly.
#
# Idempotent: re-running after a successful run changes nothing further and
# exits 0. Every step is logged; nothing here touches containers, Docker
# Compose, or application state.
# ---------------------------------------------------------------------------
set -euo pipefail

log() { printf '%s harden-production-host: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "ERROR: $*"; exit 1; }

[ "$(id -u)" -eq 0 ] || die "must run as root (sudo scripts/harden-production-host.sh)"
[ "$(uname -s)" = "Linux" ] || die "this host is $(uname -s), not Linux — refusing. This script is for the real beta host only, never a dev machine."
command -v systemctl >/dev/null 2>&1 || die "systemctl not found — this script assumes systemd (Ubuntu LTS, per the deployment runbook)"
command -v iptables >/dev/null 2>&1 || die "iptables not found"

DISABLE_SSHD=false
for arg in "$@"; do
  case "$arg" in
    --disable-sshd) DISABLE_SSHD=true ;;
    -h|--help) grep '^#' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown argument: $arg" ;;
  esac
done

# --- 1. Docker daemon: bound container logs + address-pool headroom -------
#
# Sandboxes get --log-opt max-size from the orchestrator already (#119);
# this covers what does not: the Docker-track DinD container and the kind
# node, which inherit the daemon default (unbounded json-file) — A-10.
# default-address-pools answers the address-pool exhaustion documented in
# overnight-final-validation-2026-09-29.md §10 step 4.
DAEMON_JSON=/etc/docker/daemon.json
DESIRED_DAEMON_JSON='{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "default-address-pools": [
    { "base": "10.200.0.0/16", "size": 24 }
  ]
}'

if [ -f "$DAEMON_JSON" ] && diff -q <(printf '%s' "$DESIRED_DAEMON_JSON") "$DAEMON_JSON" >/dev/null 2>&1; then
  log "daemon.json already matches the desired config — skipping"
else
  if [ -f "$DAEMON_JSON" ]; then
    cp "$DAEMON_JSON" "$DAEMON_JSON.before-harden-$(date -u +%Y%m%dT%H%M%SZ)"
    log "existing daemon.json backed up"
  fi
  printf '%s\n' "$DESIRED_DAEMON_JSON" > "$DAEMON_JSON"
  log "wrote $DAEMON_JSON"
  log "restarting docker (this stops every running container's daemon connection briefly)"
  systemctl restart docker
  driver=$(docker info --format '{{.LoggingDriver}}' 2>/dev/null || echo "unknown")
  [ "$driver" = json-file ] || die "docker info reports logging driver '$driver', not json-file — daemon.json was not applied"
  log "confirmed: logging driver is json-file"
fi

# --- 2. DOCKER-USER: drop container access to the instance metadata service
#
# release-checklist.md row A-8: "no iptables rule ships". On a cloud VM,
# 169.254.169.254 is reachable from a container unless something blocks it;
# NetworkPolicy cannot (docs/kubernetes-network-security.md §8), and this
# plan's own IMDSv2 hop-limit-1 (infrastructure/aws/compute.tf) only helps
# against a container trying the *token* flow, not a raw GET to the
# unauthenticated legacy path on some response types. Belt and suspenders.
METADATA_IP=169.254.169.254
if iptables -C DOCKER-USER -d "$METADATA_IP" -j DROP 2>/dev/null; then
  log "DOCKER-USER already drops $METADATA_IP — skipping"
else
  iptables -I DOCKER-USER -d "$METADATA_IP" -j DROP
  log "inserted: DOCKER-USER drops $METADATA_IP"
fi

if command -v netfilter-persistent >/dev/null 2>&1; then
  netfilter-persistent save
  log "persisted iptables rules (netfilter-persistent)"
elif [ -d /etc/iptables ]; then
  iptables-save > /etc/iptables/rules.v4
  log "persisted iptables rules (iptables-save > /etc/iptables/rules.v4)"
else
  log "WARNING: no persistence mechanism found (netfilter-persistent, /etc/iptables). The DOCKER-USER rule above will NOT survive a reboot. Install iptables-persistent and re-run, or persist it some other way before going live."
fi

# --- 3. sshd posture --------------------------------------------------------
#
# This plan's security group (infrastructure/aws/network.tf) opens no
# inbound 22 at all — administration is SSM Session Manager
# (infrastructure/aws/iam.tf). A stopped sshd cannot be reached by a
# sandbox shell regardless of any firewall rule; that is strictly stronger
# than the runbook's SSH-based "key-only, bound to the public address",
# which this script applies instead when --disable-sshd is not given, for
# a host an operator still intends to reach by SSH some other way.
if $DISABLE_SSHD; then
  if systemctl is-active --quiet ssh 2>/dev/null || systemctl is-active --quiet sshd 2>/dev/null; then
    for unit in ssh sshd; do
      systemctl stop "$unit" 2>/dev/null || true
      systemctl disable "$unit" 2>/dev/null || true
    done
    log "sshd stopped and disabled — administer this host through SSM Session Manager only from now on"
  else
    log "sshd is already stopped — nothing to do"
  fi
else
  SSHD_CONFIG=/etc/ssh/sshd_config
  if [ -f "$SSHD_CONFIG" ]; then
    changed=false
    if ! grep -qE '^PasswordAuthentication\s+no' "$SSHD_CONFIG"; then
      cp "$SSHD_CONFIG" "$SSHD_CONFIG.before-harden-$(date -u +%Y%m%dT%H%M%SZ)"
      sed -i -E 's/^#?\s*PasswordAuthentication.*/PasswordAuthentication no/' "$SSHD_CONFIG"
      grep -qE '^PasswordAuthentication' "$SSHD_CONFIG" || echo 'PasswordAuthentication no' >> "$SSHD_CONFIG"
      changed=true
    fi
    if $changed; then
      sshd -t || die "sshd -t refused the edited config; restoring is manual — check $SSHD_CONFIG.before-harden-* before anything else"
      systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
      log "sshd set to key-only (PasswordAuthentication no) and reloaded"
    else
      log "sshd is already key-only — skipping"
    fi
    log "NOTE: binding sshd to the public address only (ListenAddress) is left to the operator — this script does not know the instance's address at harden time. Consider --disable-sshd instead: this plan does not use SSH for administration at all."
  else
    log "no $SSHD_CONFIG found — sshd is not installed; nothing to harden"
  fi
fi

log "done. Verify from a lab shell (deployment runbook §5.9): nc -zv -w3 <public-ip> 22 should fail or time out, and curl -m3 http://169.254.169.254/ should fail."
