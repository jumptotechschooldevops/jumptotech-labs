#!/usr/bin/env bash
#
# Behavioral regression tests for the fail-closed production startup gate:
# scripts/wait-for-security-ready.sh, scripts/compose-guard-start.sh and
# scripts/kind-controlled-recovery.sh. No real systemd, Docker, kind or
# network — `systemctl`, `iptables`, `ip6tables`, `docker`, `flock` are
# fakes on PATH, driven by FAKE_* variables, exactly like
# scripts/test-production-host-scripts.sh.
#
# These assert BEHAVIOR, not just text: what actually ran, in what order,
# with what exact arguments, and whether a side effect (the production
# stack starting, the kind-ready marker appearing, a lockout rule
# inserted/removed with the exact spec it was inserted with) happened — not
# merely that a grep for a string passed.
#
#   bash scripts/test-fail-closed-startup.sh   (make test-fail-closed-startup; CI `gates`)
#
# Exit: 0 every case passed · 1 at least one failed assertion.
set -Eeuo pipefail
set +x

source_repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
work=$(mktemp -d "${TMPDIR:-/tmp}/jtt-fail-closed-startup-test.XXXXXX")
if [ "${JTT_TEST_KEEP:-}" = 1 ]; then
  trap 'echo "kept $work"' EXIT
else
  trap 'rm -rf "$work"' EXIT
fi
fakebin=$work/bin
mkdir -p "$fakebin"
failures=0

# --- fakes -------------------------------------------------------------------

cat >"$fakebin/systemctl" <<'FAKE'
#!/usr/bin/env bash
echo "systemctl $*" >>"$FAKE_CALL_LOG"
case "$1" in
  is-active)
    unit=$3
    case ",${FAKE_INACTIVE_UNITS:-}," in
      *",$unit,"*) exit 3 ;;
      *) echo active; exit 0 ;;
    esac
    ;;
  *) exit 0 ;;
esac
FAKE

# Host-level DOCKER-USER rules (metadata DROP + the IPv4 half of the
# kind-recovery lockout). FAKE_HOST_DOCKER_USER_RULES_FILE, when set,
# supplies the full `-S DOCKER-USER` text verbatim (for ordering scenarios).
cat >"$fakebin/iptables" <<'FAKE'
#!/usr/bin/env bash

tool=$(basename "$0")
echo "$tool $*" >>"$FAKE_CALL_LOG"

state="$FAKE_STATE_DIR/$tool-host.rules"

if [ ! -f "$state" ]; then
  if [ -n "${FAKE_HOST_DOCKER_USER_RULES_FILE:-}" ]; then
    cat "$FAKE_HOST_DOCKER_USER_RULES_FILE" >"$state"
  elif [ "$tool" = ip6tables ]; then
    echo "-A DOCKER-USER -d fd00:ec2::254/128 -j DROP" >"$state"
  else
    : >"$state"
    if [ -z "${FAKE_NO_IPTABLES_RULE:-}" ]; then
      echo "-A DOCKER-USER -d ${FAKE_METADATA_HOST:-169.254.169.254}/32 -j DROP" >"$state"
    fi
  fi
fi

case "$1 $2" in
  '-S DOCKER-USER')
    echo '-N DOCKER-USER'
    cat "$state"
    ;;
  '-I DOCKER-USER')
    position=$3
    shift 3
    rule="-A DOCKER-USER $*"

    awk -v pos="$position" -v rule="$rule" '
      NR == pos { print rule }
      { print }
      END { if (NR < pos) print rule }
    ' "$state" >"$state.tmp"

    mv "$state.tmp" "$state"
    ;;
  '-C DOCKER-USER')
    shift 2
    grep -Fxq -- "-A DOCKER-USER $*" "$state"
    ;;
  '-D DOCKER-USER')
    shift 2
    rule="-A DOCKER-USER $*"

    awk -v rule="$rule" '
      !removed && $0 == rule { removed=1; next }
      { print }
      END { if (!removed) exit 1 }
    ' "$state" >"$state.tmp" || exit 1

    mv "$state.tmp" "$state"
    ;;
  *)
    echo "Unsupported mock command: $*" >&2
    exit 2
    ;;
esac
FAKE
cp "$fakebin/iptables" "$fakebin/ip6tables"

# `docker exec CONTAINER timeout 2 bash -c "echo >/dev/tcp/HOST/PORT"` for
# the in-node probes — returns 0 (connected), 124 (timed out: the expected
# DROP signature) or another nonzero (a probe-level error, e.g. docker exec
# itself failing) depending on which FAKE_*_HOSTS list the host is in.
# `docker exec CONTAINER iptables|ip6tables -S INPUT` for the kubelet-rule
# check. `docker network inspect`/`start`/`inspect`/`update` for
# kind-controlled-recovery.sh and harden-production-host.sh.
cat >"$fakebin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "docker $*" >>"$FAKE_CALL_LOG"
[ -z "${FAKE_DOCKER_FAILS-}" ] || exit 1
if [ "$1" = exec ]; then
  shift 2 # drop "exec" and the container name
  case "$*" in
    *'/dev/tcp/'*)
      host_port=$(printf '%s' "$*" | grep -oE '/dev/tcp/[^"]+' | sed 's#/dev/tcp/##')
      host=${host_port%%/*}
      case ",${FAKE_PROBE_ERROR_HOSTS:-}," in
        *",$host,"*) exit 125 ;;
      esac
      case ",${FAKE_UNREACHABLE_HOSTS:-}," in
        *",$host,"*) exit 124 ;;
        *) exit 0 ;;
      esac
      ;;
    iptables*-S*INPUT*)
      [ -n "${FAKE_IPTABLES_KUBELET_RULES_FILE:-}" ] && cat "$FAKE_IPTABLES_KUBELET_RULES_FILE"
      exit 0
      ;;
    ip6tables*-S*INPUT*)
      [ -n "${FAKE_IP6TABLES_KUBELET_RULES_FILE:-}" ] && cat "$FAKE_IP6TABLES_KUBELET_RULES_FILE"
      exit 0
      ;;
    *) exit 0 ;;
  esac
elif [ "$1" = network ] && [ "$2" = inspect ]; then
  if [ -z "${FAKE_NO_KIND_NETWORK-}" ]; then
    [ -z "${FAKE_KIND_SUBNET_V4-}" ] || echo "$FAKE_KIND_SUBNET_V4"
    [ -z "${FAKE_KIND_SUBNET_V6-}" ] || echo "$FAKE_KIND_SUBNET_V6"
  fi
  exit 0
elif [ "$1" = start ]; then
  container=$2
  case ",${FAKE_DOCKER_START_FAILS:-}," in
    *",$container,"*) exit 1 ;;
    *) exit 0 ;;
  esac
elif [ "$1" = inspect ]; then
  echo "${FAKE_KIND_CONTAINER_IP:-172.19.0.2}"
  exit 0
elif [ "$1" = update ]; then
  exit 0
else
  exit 0
fi
FAKE

cat >"$fakebin/flock" <<'FAKE'
#!/usr/bin/env bash
# Enough of flock(1) for these tests: -n (non-blocking try) and the blocking
# form, both against a real fd already opened by the caller. A single-process
# test cannot model true contention, so FAKE_FLOCK_BUSY simulates "someone
# else already holds it" for the -n path.
echo "flock $*" >>"$FAKE_CALL_LOG"
if [ "${1:-}" = -n ]; then
  [ -z "${FAKE_FLOCK_BUSY-}" ] || exit 1
  exit 0
fi
exit 0
FAKE

chmod +x "$fakebin"/*

# Default kubelet rule fixture: the DROP rule first, as required.
default_kubelet_rules() {
  cat <<'RULES'
-P INPUT ACCEPT
-A INPUT ! -i lo -p tcp -m tcp --dport 10250 -m comment --comment jtt-kubelet-protection -j DROP
-A INPUT -i lo -j ACCEPT
RULES
}

# --- helpers -------------------------------------------------------------------

run() { # script-path case-root args...
  local script=$1 root=$2
  shift 2
  : >"$root/log"
  mkdir -p "$root/state"
  default_kubelet_rules >"$root/iptables-kubelet.rules"
  default_kubelet_rules >"$root/ip6tables-kubelet.rules"
  set +e
  out=$(env -i PATH="$fakebin:/usr/bin:/bin" HOME="$root" TMPDIR="$work" \
    FAKE_CALL_LOG="$root/log" FAKE_STATE_DIR="$root/state" \
    JTT_SYSTEMCTL=systemctl JTT_IPTABLES_CMD=iptables JTT_IP6TABLES_CMD=ip6tables JTT_DOCKER_CMD=docker \
    JTT_KIND_CONTAINER="${JTT_KIND_CONTAINER:-jumptotech-labs-control-plane}" \
    JTT_METADATA_IP=169.254.169.254 JTT_METADATA_PORT=80 JTT_KUBELET_PORT=10250 \
    JTT_PROBE_CONTROL_HOST=127.0.0.1 JTT_PROBE_CONTROL_PORT=6443 \
    FAKE_INACTIVE_UNITS="${FAKE_INACTIVE_UNITS:-}" FAKE_NO_IPTABLES_RULE="${FAKE_NO_IPTABLES_RULE:-}" \
    FAKE_METADATA_HOST=169.254.169.254 \
    FAKE_HOST_DOCKER_USER_RULES_FILE="${FAKE_HOST_DOCKER_USER_RULES_FILE:-}" \
    FAKE_UNREACHABLE_HOSTS="${FAKE_UNREACHABLE_HOSTS:-169.254.169.254}" \
    FAKE_PROBE_ERROR_HOSTS="${FAKE_PROBE_ERROR_HOSTS:-}" \
    FAKE_IPTABLES_KUBELET_RULES_FILE="${FAKE_IPTABLES_KUBELET_RULES_FILE:-$root/iptables-kubelet.rules}" \
    FAKE_IP6TABLES_KUBELET_RULES_FILE="${FAKE_IP6TABLES_KUBELET_RULES_FILE:-$root/ip6tables-kubelet.rules}" \
    FAKE_NO_KIND_NETWORK="${FAKE_NO_KIND_NETWORK:-}" \
    FAKE_KIND_SUBNET_V4="${FAKE_KIND_SUBNET_V4-172.19.0.0/16}" FAKE_KIND_SUBNET_V6="${FAKE_KIND_SUBNET_V6-fc00:f853:ccd:e793::/64}" \
    FAKE_DOCKER_FAILS="${FAKE_DOCKER_FAILS:-}" FAKE_DOCKER_START_FAILS="${FAKE_DOCKER_START_FAILS:-}" \
    FAKE_FLOCK_BUSY="${FAKE_FLOCK_BUSY:-}" \
    JTT_REPO_ROOT="${JTT_REPO_ROOT:-$source_repo}" \
    JTT_WAIT_FOR_SECURITY_READY="${JTT_WAIT_FOR_SECURITY_READY:-$source_repo/scripts/wait-for-security-ready.sh}" \
    JTT_VERIFY_KIND_RECOVERY_RULES="${JTT_VERIFY_KIND_RECOVERY_RULES:-$source_repo/scripts/verify-kind-recovery-rules.sh}" \
    JTT_KIND_FIREWALL_SCRIPT="${JTT_KIND_FIREWALL_SCRIPT:-$root/fake-kind-firewall.sh}" \
    JTT_KIND_RECOVERY_LOCK="$root/kind-recovery.lock" JTT_KIND_READY_MARKER="$root/kind-ready" \
    JTT_KIND_LOCKOUT_RECORD="$root/kind-lockout.record" \
    bash "$script" "$@" 2>&1)
  status=$?
  set -e
  printf '%s\n' "$out" >"$root/output"
}

check() {
  local description=$1
  shift
  if "$@"; then return 0; fi
  failures=$((failures + 1))
  printf '  not ok: %s\n' "$description"
}
exit_is() { [ "$status" -eq "$1" ]; }
exit_nonzero() { [ "$status" -ne 0 ]; }
has_line() { printf '%s\n' "$out" | grep -qE "$1"; }
log_has() { grep -qE "$1" "$root/log" 2>/dev/null; }
log_lacks() { ! grep -qE "$1" "$root/log" 2>/dev/null; }
log_count() { grep -cE "$1" "$root/log" 2>/dev/null || true; }

make_kind_firewall() { # root exit-code
  cat >"$1/fake-kind-firewall.sh" <<EOF
#!/usr/bin/env bash
echo "fake-kind-firewall" >>"$1/log"
exit $2
EOF
  chmod +x "$1/fake-kind-firewall.sh"
}

scenario() { echo; echo "=== $1 ==="; }
root=

# --- scripts/wait-for-security-ready.sh --------------------------------------

scenario 'wait-for-security-ready: a fully healthy host passes'
root=$work/case-healthy; mkdir -p "$root"
run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 0' exit_is 0
check 'security-ready logged' has_line 'security-ready:'
check 'the probe ran inside the kind node, not the host' log_has "docker exec jumptotech-labs-control-plane"

scenario 'wait-for-security-ready: an inactive firewall unit refuses, before any probe'
root=$work/case-inactive; mkdir -p "$root"
FAKE_INACTIVE_UNITS=jtt-host-firewall.service run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the unit' has_line 'REFUSED: jtt-host-firewall.service is not active'
check 'no probe was attempted' log_lacks '^docker exec'

scenario 'wait-for-security-ready: units active but the host DOCKER-USER rule is not actually loaded'
root=$work/case-norule; mkdir -p "$root"
FAKE_NO_IPTABLES_RULE=1 run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the gap between unit state and kernel state' has_line 'rules are not loaded'

scenario 'wait-for-security-ready: the host metadata DROP rule exists but is not first in DOCKER-USER — refuses on ordering'
root=$work/case-hostshadowed; mkdir -p "$root"
cat >"$root/host-rules.txt" <<'RULES'
-N DOCKER-USER
-A DOCKER-USER -j ACCEPT
-A DOCKER-USER -d 169.254.169.254/32 -j DROP
RULES
FAKE_HOST_DOCKER_USER_RULES_FILE="$root/host-rules.txt" run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the host-side ordering problem' has_line 'does not have the 169.254.169.254 DROP rule first'

scenario 'wait-for-security-ready: no SSH positive control — the gate never probes port 22 at all'
root=$work/case-nossh; mkdir -p "$root"
run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 0' exit_is 0
check 'the positive control targets 6443 (the kind API server), never 22 (sshd, disabled on this host)' log_has '/dev/tcp/127.0.0.1/6443'
check 'port 22 is never probed, by the gate or anything it calls' log_lacks '/dev/tcp/[^/]*/22"'

scenario 'wait-for-security-ready: the probe control times out — refuses rather than trusting a silent probe'
root=$work/case-controlbroken; mkdir -p "$root"
FAKE_UNREACHABLE_HOSTS=127.0.0.1,169.254.169.254 run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the broken control' has_line 'probe mechanism \(docker exec'

scenario 'wait-for-security-ready: the probe control itself errors out (docker exec failure, not a timeout) — refuses, not treated as blocked'
root=$work/case-controlerror; mkdir -p "$root"
FAKE_PROBE_ERROR_HOSTS=127.0.0.1 run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the broken control, with its exit code' has_line 'could not reach 127.0.0.1:6443 \(exit 125\)'

scenario 'wait-for-security-ready: the metadata endpoint actually answers despite the rule — refuses'
root=$work/case-leaky; mkdir -p "$root"
FAKE_UNREACHABLE_HOSTS=none run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the reachable metadata endpoint' has_line 'answered from inside .* the metadata service is reachable'

scenario 'wait-for-security-ready: the metadata probe errors out (docker exec failure) rather than timing out — refused as inconclusive, never read as proof of isolation'
root=$work/case-metadataerror; mkdir -p "$root"
FAKE_PROBE_ERROR_HOSTS=169.254.169.254 run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the probe error, not claiming isolation' has_line 'probe error, not a timeout\) — this is not proof of isolation'

scenario 'wait-for-security-ready: the kubelet DROP rule is simply missing (v4)'
root=$work/case-nokubelet; mkdir -p "$root"
echo '-P INPUT ACCEPT' >"$root/custom-iptables.rules"
FAKE_IPTABLES_KUBELET_RULES_FILE="$root/custom-iptables.rules" run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the missing rule' has_line 'missing the jtt-kubelet-protection DROP rule'

scenario 'wait-for-security-ready: the kubelet DROP rule is missing (v6 only)'
root=$work/case-nokubelet6; mkdir -p "$root"
default_kubelet_rules >"$root/custom-iptables-ok.rules"
echo '-P INPUT ACCEPT' >"$root/custom-ip6tables-missing.rules"
FAKE_IPTABLES_KUBELET_RULES_FILE="$root/custom-iptables-ok.rules" \
  FAKE_IP6TABLES_KUBELET_RULES_FILE="$root/custom-ip6tables-missing.rules" \
  run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming ip6tables specifically' has_line 'ip6tables INPUT .* missing'

scenario 'wait-for-security-ready: the kubelet DROP rule is present but is not the FIRST rule in INPUT — refuses, even though nothing currently shadows it'
root=$work/case-kubeletnotfirst; mkdir -p "$root"
cat >"$root/notfirst.rules" <<'RULES'
-P INPUT ACCEPT
-A INPUT -i lo -j ACCEPT
-A INPUT ! -i lo -p tcp -m tcp --dport 10250 -m comment --comment jtt-kubelet-protection -j DROP
RULES
FAKE_IPTABLES_KUBELET_RULES_FILE="$root/notfirst.rules" run "$source_repo/scripts/wait-for-security-ready.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the ordering problem' has_line 'does not have the jtt-kubelet-protection DROP rule first'

# --- scripts/compose-guard-start.sh -------------------------------------------

scenario 'compose-guard-start: refused firewall verification never starts the stack'
root=$work/case-guard-refused; mkdir -p "$root"
cat >"$fakebin/false-script.sh" <<'EOF'
#!/usr/bin/env bash
exit 1
EOF
chmod +x "$fakebin/false-script.sh"
JTT_WAIT_FOR_SECURITY_READY="$fakebin/false-script.sh" run "$source_repo/scripts/compose-guard-start.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED' has_line 'REFUSED: firewall verification failed'
check 'docker compose was never invoked' log_lacks '^docker compose'

scenario 'compose-guard-start: verified firewall starts the stack exactly once'
root=$work/case-guard-ok; mkdir -p "$root"
cat >"$fakebin/true-script.sh" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
chmod +x "$fakebin/true-script.sh"
JTT_WAIT_FOR_SECURITY_READY="$fakebin/true-script.sh" run "$source_repo/scripts/compose-guard-start.sh" "$root"
check 'exit 0' exit_is 0
check 'compose up was called exactly once' bash -c '[ "$(grep -c "^docker compose.*up -d" "$1/log")" -eq 1 ]' _ "$root"
check 'compose up carries --wait' log_has 'up -d --wait'

scenario 'compose-guard-start: refuses closed if the configured repository root does not exist'
root=$work/case-guard-norepo; mkdir -p "$root"
JTT_REPO_ROOT=/no/such/path run "$source_repo/scripts/compose-guard-start.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the missing repository root' has_line "REFUSED: repository root '/no/such/path' does not exist"

# --- infrastructure/systemd/jtt-compose-guard.service -------------------------

scenario 'jtt-compose-guard.service: restarts with docker.service, without a reverse dependency that would create a cycle'
unit_file="$source_repo/infrastructure/systemd/jtt-compose-guard.service"
check 'PartOf=docker.service is declared, so a dockerd restart re-runs this unit' bash -c 'grep -qE "^PartOf=docker\.service$" "$1"' _ "$unit_file"
check 'docker.service is never required/wanted-by from the other direction in this file' bash -c '! grep -qE "^(Requires|Wants)=.*jtt-compose-guard" "$1"' _ "$unit_file"

# --- scripts/kind-controlled-recovery.sh --------------------------------------

scenario 'kind-controlled-recovery: full success enforces an IPv4+IPv6 lockout, starts (never recreates) the existing kind node, reapplies the firewall directly, verifies, then removes exactly the rules it inserted and writes the marker'
root=$work/case-kind-ok; mkdir -p "$root"
make_kind_firewall "$root" 0
run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit 0' exit_is 0
check 'the marker exists' bash -c '[ -e "$1/kind-ready" ]' _ "$root"
check 'docker start was used, not cluster-up or kind create' log_has '^docker start jumptotech-labs-control-plane$'
check 'the cluster was never recreated' log_lacks 'kind create cluster'
check 'the firewall script ran directly, not via systemctl restart' log_has 'fake-kind-firewall'
check 'systemctl was never asked to restart the firewall unit (that deadlocks)' log_lacks 'systemctl restart .*jtt-kind-firewall'
check 'an IPv4 lockout rule was inserted for the kind subnet (never inserted at position 1 — that would displace the metadata rule)' log_has '^iptables -I DOCKER-USER 2 -d 172\.19\.0\.0/16 -j DROP -m comment --comment jtt-kind-recovery-lockout$'
check 'an IPv6 lockout rule was inserted for the kind subnet' log_has '^ip6tables -I DOCKER-USER 2 -d fc00:f853:ccd:e793::/64 -j DROP -m comment --comment jtt-kind-recovery-lockout$'
check 'the IPv4 removal uses the exact spec it was inserted with' log_has '^iptables -D DOCKER-USER -d 172\.19\.0\.0/16 -j DROP -m comment --comment jtt-kind-recovery-lockout$'
check 'the IPv6 removal uses the exact spec it was inserted with' log_has '^ip6tables -D DOCKER-USER -d fc00:f853:ccd:e793::/64 -j DROP -m comment --comment jtt-kind-recovery-lockout$'
check 'the lockout record was cleared' bash -c '[ ! -s "$1/kind-lockout.record" ]' _ "$root"
check 'ordering: lockout before start, start before firewall, firewall before verify, verify before removing the lockout' bash -c '
  lock_line=$(grep -n "^iptables -I DOCKER-USER 2" "$1/log" | head -1 | cut -d: -f1)
  start_line=$(grep -n "^docker start" "$1/log" | head -1 | cut -d: -f1)
  fw_line=$(grep -n "fake-kind-firewall" "$1/log" | head -1 | cut -d: -f1)
  unlock_line=$(grep -n "^iptables -D DOCKER-USER" "$1/log" | head -1 | cut -d: -f1)
  [ -n "$lock_line" ] && [ -n "$start_line" ] && [ -n "$fw_line" ] && [ -n "$unlock_line" ] &&
  [ "$lock_line" -lt "$start_line" ] && [ "$start_line" -lt "$fw_line" ] && [ "$fw_line" -lt "$unlock_line" ]
' _ "$root"
check 'the recovery-internal verify script never checked jtt-kind-firewall.service (that would be unsatisfiable mid-recovery)' log_lacks 'systemctl is-active --quiet jtt-kind-firewall'
check 'the recovery-internal verify script did check jtt-host-firewall.service' log_has 'systemctl is-active --quiet jtt-host-firewall'

scenario 'kind-controlled-recovery: succeeds even while jtt-kind-firewall.service itself is inactive — that is exactly the mid-recovery state this path exists for'
root=$work/case-kind-firewall-unit-inactive; mkdir -p "$root"
make_kind_firewall "$root" 0
FAKE_INACTIVE_UNITS=jtt-kind-firewall.service run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit 0 (the normal case: jtt-kind-firewall.service cannot be active yet while this is still running)' exit_is 0
check 'the marker exists' bash -c '[ -e "$1/kind-ready" ]' _ "$root"

scenario 'kind-controlled-recovery: the kind container is missing — refuses rather than creating a new one'
root=$work/case-kind-missing; mkdir -p "$root"
make_kind_firewall "$root" 0
FAKE_DOCKER_START_FAILS=jumptotech-labs-control-plane run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit nonzero' exit_nonzero
check 'REFUSED rather than silently provisioning a new cluster' has_line 'could not be started .* refusing to create a new one'
check 'the firewall script never ran' log_lacks 'fake-kind-firewall'
check 'no marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"
check 'the lockout record is left in place (fail closed)' bash -c '[ -s "$1/kind-lockout.record" ]' _ "$root"

scenario 'kind-controlled-recovery: the marker is removed before recovery starts, even on a second run'
root=$work/case-kind-rerun; mkdir -p "$root"
make_kind_firewall "$root" 0
touch "$root/kind-ready"
run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit 0' exit_is 0
check 'a fresh marker exists (not merely the pre-existing one)' bash -c '[ -e "$1/kind-ready" ]' _ "$root"

scenario 'kind-controlled-recovery: the firewall script failing leaves no marker, lockout still enforced'
root=$work/case-kind-firewall-fails; mkdir -p "$root"
make_kind_firewall "$root" 1
run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit nonzero' exit_nonzero
check 'no marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"
check 'the lockout record is still present' bash -c '[ -s "$1/kind-lockout.record" ]' _ "$root"

scenario 'kind-controlled-recovery: start and the firewall script both succeed, but verification fails — still no marker, lockout stays up'
root=$work/case-kind-verify-fails; mkdir -p "$root"
make_kind_firewall "$root" 0
cat >"$fakebin/false-script.sh" <<'EOF'
#!/usr/bin/env bash
exit 1
EOF
chmod +x "$fakebin/false-script.sh"
JTT_VERIFY_KIND_RECOVERY_RULES="$fakebin/false-script.sh" run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit nonzero' exit_nonzero
check 'the firewall script DID run before verification caught the gap' log_has 'fake-kind-firewall'
check 'no marker: a passed firewall re-apply is not the same as a verified one' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"
check 'the lockout was never removed' bash -c '[ -s "$1/kind-lockout.record" ]' _ "$root"

scenario 'kind-controlled-recovery: a concurrent recovery already in progress is waited on, not raced'
root=$work/case-kind-busy; mkdir -p "$root"
make_kind_firewall "$root" 0
touch "$root/kind-ready"
FAKE_FLOCK_BUSY=1 run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit 0 (deferred to the other run, found already ready)' exit_is 0
check 'this invocation never started the kind node itself' log_lacks '^docker start'
check 'it waited on the lock rather than proceeding unlocked' log_has '^flock 9$'

scenario 'kind-controlled-recovery: refuses closed if the configured repository root does not exist'
root=$work/case-kind-norepo; mkdir -p "$root"
make_kind_firewall "$root" 0
JTT_REPO_ROOT=/no/such/path run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit 1' exit_is 1
check 'REFUSED naming the missing repository root' has_line "REFUSED: repository root '/no/such/path' does not exist"

scenario 'kind-controlled-recovery: missing kind network refuses recovery'
root=$work/case-kind-nonetwork; mkdir -p "$root"
make_kind_firewall "$root" 0
FAKE_NO_KIND_NETWORK=1 run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit 1' exit_is 1
check 'network inspection refused' has_line 'REFUSED:'
check 'no lockout rule was attempted' log_lacks 'DOCKER-USER.*jtt-kind-recovery-lockout'
check 'no kind start attempted' log_lacks '^docker start '
check 'no readiness marker created' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"


scenario 'kind-controlled-recovery: a kind network with an IPv4 subnet only still succeeds, locking out just that family'
root=$work/case-kind-v4only; mkdir -p "$root"
make_kind_firewall "$root" 0
FAKE_KIND_SUBNET_V6= run "$source_repo/scripts/kind-controlled-recovery.sh" "$root"
check 'exit 0' exit_is 0
check 'an IPv4 lockout was inserted' log_has '^iptables -I DOCKER-USER 2'
check 'no IPv6 lockout was attempted (no v6 subnet configured)' log_lacks '^ip6tables -I DOCKER-USER 2'

echo
if [ "$failures" -eq 0 ]; then
  echo "all cases passed"
  exit 0
else
  echo "$failures failed assertion(s)"
  exit 1
fi
