#!/usr/bin/env bash

set -Eeuo pipefail

iptables=${JTT_IPTABLES_CMD:-iptables}
ip6tables=${JTT_IP6TABLES_CMD:-ip6tables}

log() {
  printf '%s host-metadata-firewall: %s\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

ensure_metadata_drop() {
  local cmd=$1 address=$2
  local rules first expected

  expected="-A DOCKER-USER -d $address -j DROP"

  rules=$("$cmd" -w 10 -S DOCKER-USER)

  first=$(printf '%s\n' "$rules" |
    awk '/^-A DOCKER-USER / && !seen {
      print
      seen=1
    }')

  if [ "$first" != "$expected" ]; then
    log "Installing first-position metadata DROP: $cmd $address"

    "$cmd" -w 10 -I DOCKER-USER 1 \
      -d "$address" -j DROP
  fi

  "$cmd" -w 10 -C DOCKER-USER \
    -d "$address" -j DROP

  rules=$("$cmd" -w 10 -S DOCKER-USER)

  first=$(printf '%s\n' "$rules" |
    awk '/^-A DOCKER-USER / && !seen {
      print
      seen=1
    }')

  if [ "$first" != "$expected" ]; then
    log "REFUSED: metadata DROP is not first: $cmd $address"
    return 1
  fi

  log "PASS: $cmd metadata protection verified"
}

ensure_metadata_drop "$iptables" "169.254.169.254/32"
ensure_metadata_drop "$ip6tables" "fd00:ec2::254/128"

log "PASS: IPv4 and IPv6 metadata firewall verified"
