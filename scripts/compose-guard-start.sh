#!/usr/bin/env bash
#
# The only thing that starts the production stack after a boot.
#
# docker-compose.production*.yml use `restart: on-failure:5`, not
# `unless-stopped` — Docker's own daemon-start reconciliation never restores
# an `on-failure` container just because dockerd started, so nothing auto-
# starts student workloads on an EC2 reboot, a `dockerd` restart, or a crash
# of this very script. This script is what replaces that reconciliation:
# verify the firewall, then `prod up -d`.
#
#   scripts/compose-guard-start.sh
#   ExecStart= of infrastructure/systemd/jtt-compose-guard.service
#
# Idempotent: `docker compose up -d` on an already-running stack changes
# nothing. Safe to re-run by hand after an operator's `prod down`.
#
# Explicit repository path: installed to /usr/local/bin (see
# scripts/harden-production-host.sh step 4), so resolving the repo root
# relative to this script's own location would resolve to /usr/local, not
# the checkout at /srv/jumptotech-labs — breaking the `production-host-lib.sh`
# source below and silently failing every boot. JTT_REPO_ROOT overrides for
# tests.
#
# Exit: 0 verified and started (or already running) · 1 refused, nothing
# started · 2 usage error.
set -Eeuo pipefail

repo=${JTT_REPO_ROOT:-/srv/jumptotech-labs}
[ -d "$repo" ] || { echo "compose-guard-start: REFUSED: repository root '$repo' does not exist (set JTT_REPO_ROOT)" >&2; exit 1; }
# shellcheck source=scripts/production-host-lib.sh
security_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)

if [ "$security_dir" = /usr/local/bin ]; then
  security_dir=/usr/local/lib/jumptotech
fi

# shellcheck source=scripts/production-host-lib.sh
. "$security_dir/production-host-lib.sh"
jtt_repo=$repo

wait_script=${JTT_WAIT_FOR_SECURITY_READY:-"$security_dir/wait-for-security-ready.sh"}

[ $# -eq 0 ] || { echo "usage: $0 (no arguments)" >&2; exit 2; }

log() { printf '%s compose-guard-start: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

if ! "$wait_script"; then
  log "REFUSED: firewall verification failed — the production stack was NOT started"
  exit 1
fi

log "firewall verified — starting the production stack"
jtt_prod up -d --wait
log "production stack started"
