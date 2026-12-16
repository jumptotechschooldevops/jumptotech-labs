#!/usr/bin/env bash
# shellcheck disable=SC2154 # systemctl/iptables/docker_cmd/kind_container/metadata_host/
# metadata_port/kubelet_port/control_host/control_port/log/refuse: all assigned
# by the sourcing caller (wait-for-security-ready.sh / verify-kind-recovery-rules.sh),
# never in this file.
#
# Shared kernel-rule-and-probe verification, sourced by both
# scripts/wait-for-security-ready.sh (the normal-startup gate, which also
# requires jtt-kind-firewall.service to be active) and
# scripts/verify-kind-recovery-rules.sh (the recovery-internal gate, which
# cannot require that — see the latter's header for why). Everything here is
# the part both scripts agree on: the kernel state and functional probes,
# never a systemd unit's own status. Callers do their own `systemctl
# is-active` checks before calling jtt_verify_kernel_security_rules.
#
# Expects these already set by the caller: systemctl (unused here, kept for
# interface symmetry with callers), iptables, docker_cmd, kind_container,
# metadata_host, metadata_port, kubelet_port, control_host, control_port,
# log, refuse.
set -Eeuo pipefail

jtt_verify_kernel_security_rules() {
  local kubelet_rule="! -i lo -p tcp -m tcp --dport ${kubelet_port} -m comment --comment jtt-kubelet-protection -j DROP"
  local metadata_rule="-d ${metadata_host}/32 -j DROP"

  # Host-side: the IMDS drop in DOCKER-USER governs every container's
  # metadata access (not kind-specific), so it is legitimately checked on
  # the host — both that it exists, and that it is the first rule in the
  # chain (an earlier ACCEPT/other rule matching the same destination could
  # shadow it). A kind-recovery lockout rule is appended, never inserted
  # ahead of it, specifically so this ordering holds even mid-recovery.
  local host_rules host_first
  host_rules=$($iptables -S DOCKER-USER 2>/dev/null) \
    || refuse "could not read iptables DOCKER-USER rules — host metadata protection cannot be verified"
  printf '%s\n' "$host_rules" | grep -Fq -- "$metadata_rule" \
    || refuse "iptables DOCKER-USER does not drop $metadata_host — jtt-host-firewall.service rules are not loaded"
  host_first=$(printf '%s\n' "$host_rules" | grep '^-A DOCKER-USER ' | head -1 | sed 's/^-A DOCKER-USER //')
  [ "$host_first" = "$metadata_rule" ] \
    || refuse "iptables DOCKER-USER does not have the $metadata_host DROP rule first (found '$host_first' first instead) — an earlier rule could shadow it"

  # IPv6 metadata protection must also exist and be first.
  local host_rules_v6 host_first_v6
  local metadata_rule_v6="-d fd00:ec2::254/128 -j DROP"

  host_rules_v6=$("${JTT_IP6TABLES_CMD:-ip6tables}" -S DOCKER-USER 2>/dev/null) \
    || refuse "could not read ip6tables DOCKER-USER rules"

  host_first_v6=$(printf '%s\n' "$host_rules_v6" |
    awk '/^-A DOCKER-USER / && !seen {
      sub(/^-A DOCKER-USER /, "")
      print
      seen=1
    }')

  [ "$host_first_v6" = "$metadata_rule_v6" ] \
    || refuse "ip6tables DOCKER-USER does not have the IPv6 metadata DROP rule first"


  # `/dev/tcp` rather than nc/netcat: not guaranteed installed inside the
  # kind node image, whereas bash (hence this redirection) is. Returns the
  # real exit status (0 connected, 124 timed out under the wrapper,
  # anything else a probe-level error) rather than collapsing it to a
  # boolean.
  probe_in_node() { # host port
    "$docker_cmd" exec "$kind_container" timeout 2 bash -c "echo >\"/dev/tcp/$1/$2\"" >/dev/null 2>&1
  }

  local control_status=0
  probe_in_node "$control_host" "$control_port" || control_status=$?
  [ "$control_status" -eq 0 ] \
    || refuse "the probe mechanism (docker exec into $kind_container) could not reach $control_host:$control_port (exit $control_status) — cannot trust a metadata/kubelet probe result either way"

  # Negative control: the metadata endpoint, probed from inside the kind
  # node (the protected/student-workload network), must actually be
  # unreachable — and specifically time out (DROP), not merely exit nonzero
  # for some other reason, before that is read as "blocked".
  local metadata_status=0
  probe_in_node "$metadata_host" "$metadata_port" || metadata_status=$?
  case "$metadata_status" in
    0) refuse "$metadata_host:$metadata_port answered from inside $kind_container — the metadata service is reachable despite the DOCKER-USER rule" ;;
    124) : ;; # timed out under the wrapper: consistent with -j DROP, the expected and only accepted proof of isolation
    *) refuse "probing $metadata_host:$metadata_port from inside $kind_container failed with exit $metadata_status (docker exec/probe error, not a timeout) — this is not proof of isolation" ;;
  esac

  # Kubelet protection: the exact installed rule, both address families,
  # read from inside the kind node, and required to be the FIRST rule
  # appended to INPUT — not merely unshadowed by whatever else happens to
  # be there today.
  check_kubelet_rule() { # family
    local family=$1 rules first
    rules=$("$docker_cmd" exec "$kind_container" "${family}tables" -S INPUT 2>/dev/null) \
      || refuse "could not read ${family}tables INPUT rules inside $kind_container — $family kubelet protection cannot be verified"
    printf '%s\n' "$rules" | grep -Fq -- "$kubelet_rule" \
      || refuse "${family}tables INPUT inside $kind_container is missing the jtt-kubelet-protection DROP rule for --dport $kubelet_port"
    first=$(printf '%s\n' "$rules" | grep '^-A INPUT ' | head -1 | sed 's/^-A INPUT //')
    [ "$first" = "$kubelet_rule" ] \
      || refuse "${family}tables INPUT inside $kind_container does not have the jtt-kubelet-protection DROP rule first (found '$first' first instead) — ordering matters even when nothing else currently shadows it"
  }
  check_kubelet_rule ip
  check_kubelet_rule ip6
}
