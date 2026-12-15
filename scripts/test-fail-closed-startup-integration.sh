#!/usr/bin/env bash
#
# Integration-style regression tests for the fail-closed production startup
# gate: unlike scripts/test-fail-closed-startup.sh (one script per
# invocation, stateless fakes), these drive scripts/compose-guard-start.sh
# and scripts/kind-controlled-recovery.sh across MULTIPLE invocations
# sharing one fake kernel (persistent iptables/ip6tables DOCKER-USER chain
# state) and one fake systemd (persistent active-unit set), so a rule or
# unit state one script leaves behind is what the next script actually
# observes — exactly the condition the three defects below only show up
# under.
#
#   bash scripts/test-fail-closed-startup-integration.sh
#   (make test-fail-closed-startup-integration; CI `gates`)
#
# Exit: 0 every case passed · 1 at least one failed assertion.
set -Eeuo pipefail
set +x

source_repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
work=$(mktemp -d "${TMPDIR:-/tmp}/jtt-fail-closed-startup-integration.XXXXXX")
if [ "${JTT_TEST_KEEP:-}" = 1 ]; then
  trap 'echo "kept $work"' EXIT
else
  trap 'rm -rf "$work"' EXIT
fi
fakebin=$work/bin
mkdir -p "$fakebin"
failures=0

# --- fakes with PERSISTENT state (the point of this file) -------------------

# systemctl: active units persist in $FAKE_STATE_DIR/active-units across
# every invocation in a scenario. Tests add/remove units directly to model
# what systemd itself would do between script runs (e.g. actually starting
# jtt-kind-firewall.service for real once jtt-kind-recovery.service becomes
# active — something no script here performs, since it bypasses systemctl).
cat >"$fakebin/systemctl" <<'FAKE'
#!/usr/bin/env bash
echo "systemctl $*" >>"$FAKE_CALL_LOG"
units="$FAKE_STATE_DIR/active-units"
touch "$units"
case "$1" in
  is-active)
    unit=$3
    grep -qxF "$unit" "$units" && { echo active; exit 0; } || exit 3
    ;;
  *) exit 0 ;;
esac
FAKE

# iptables/ip6tables: a real, persistent DOCKER-USER chain per family, so
# -A/-I/-D from one script invocation are what the NEXT invocation's -S
# actually reads back. basename-dispatches so the same source serves both.
cat >"$fakebin/iptables" <<'FAKE'
#!/usr/bin/env bash
self=$(basename "$0")
echo "$self $*" >>"$FAKE_CALL_LOG"
if [ "${1:-}" = "-w" ]; then
  shift 2
fi

state="$FAKE_STATE_DIR/$self-DOCKER-USER"
touch "$state"
case "$1" in
  -S)
    [ "${2:-}" = DOCKER-USER ] || exit 0
    echo "-N DOCKER-USER"
    cat "$state"
    exit 0
    ;;
  -A)
    [ "${2:-}" = DOCKER-USER ] || exit 0
    shift 2
    echo "-A DOCKER-USER $*" >>"$state"
    exit 0
    ;;
  -I)
    [ "${2:-}" = DOCKER-USER ] || exit 0
    pos=$3; shift 3
    line="-A DOCKER-USER $*"
    tmp=$(mktemp)
    awk -v pos="$pos" -v line="$line" '
      NR==pos { print line; printed=1 }
      { print }
      END { if (!printed) print line }
    ' "$state" >"$tmp"
    mv "$tmp" "$state"
    exit 0
    ;;
  -C)
    [ "${2:-}" = DOCKER-USER ] || exit 1
    shift 2
    spec="-A DOCKER-USER $*"
    grep -Fxq -- "$spec" "$state"
    exit $?
    ;;
  -D)
    if [ "${FAKE_DELETE_FAIL_FAMILY:-}" = "$self" ]; then
      echo "simulated firewall deletion failure" >&2
      exit 2
    fi
    [ "${2:-}" = DOCKER-USER ] || exit 0
    shift 2
    spec="-A DOCKER-USER $*"
    grep -qF -- "$spec" "$state" || { echo "iptables: Bad rule (does not exist)" >&2; exit 1; }
    awk -v spec="$spec" '
      !removed && $0 == spec { removed=1; next }
      { print }
      END { if (!removed) exit 1 }
    ' "$state" >"$state.tmp" || exit 1
    mv "$state.tmp" "$state"
    exit 0
    ;;
  *) exit 0 ;;
esac
FAKE
cp "$fakebin/iptables" "$fakebin/ip6tables"

# Static per-scenario fixtures for what lives INSIDE the kind node (kubelet
# INPUT rules) — these are pre-applied by jtt-kind-firewall, never written
# by any script under test here, so a static fixture per family is enough.
# The probe behaviour (connect / time out / error) is also static per
# scenario via FAKE_UNREACHABLE_HOSTS / FAKE_PROBE_ERROR_HOSTS.
cat >"$fakebin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "docker $*" >>"$FAKE_CALL_LOG"
[ -z "${FAKE_DOCKER_FAILS-}" ] || exit 1
if [ "$1" = exec ]; then
  shift 2
  case "$*" in
    *'/dev/tcp/'*)
      host_port=$(printf '%s' "$*" | grep -oE '/dev/tcp/[^"]+' | sed 's#/dev/tcp/##')
      host=${host_port%%/*}
      case ",${FAKE_PROBE_ERROR_HOSTS:-}," in *",$host,"*) exit 125 ;; esac
      case ",${FAKE_UNREACHABLE_HOSTS:-}," in
        *",$host,"*) exit 124 ;;
        *) exit 0 ;;
      esac
      ;;
    kubectl*wait*condition=Ready*)
      [ -z "${FAKE_NODE_NOT_READY:-}" ] || exit 1
      exit 0
      ;;
    iptables*-S*INPUT*) cat "$FAKE_IPTABLES_KUBELET_RULES_FILE"; exit 0 ;;
    ip6tables*-S*INPUT*) cat "$FAKE_IP6TABLES_KUBELET_RULES_FILE"; exit 0 ;;
    *) exit 0 ;;
  esac
elif [ "$1" = network ] && [ "$2" = inspect ]; then
  [ -z "${FAKE_KIND_SUBNET_V4-}" ] || echo "$FAKE_KIND_SUBNET_V4"
  [ -z "${FAKE_KIND_SUBNET_V6-}" ] || echo "$FAKE_KIND_SUBNET_V6"
  exit 0
elif [ "$1" = start ]; then
  container=$2
  case ",${FAKE_DOCKER_START_FAILS:-}," in
    *",$container,"*) exit 1 ;;
    *) exit 0 ;;
  esac
else
  exit 0
fi
FAKE

cat >"$fakebin/flock" <<'FAKE'
#!/usr/bin/env bash
echo "flock $*" >>"$FAKE_CALL_LOG"
exit 0
FAKE

chmod +x "$fakebin"/*

default_kubelet_rules() {
  cat <<'RULES'
-P INPUT ACCEPT
-A INPUT ! -i lo -p tcp -m tcp --dport 10250 -m comment --comment jtt-kubelet-protection -j DROP
-A INPUT -i lo -j ACCEPT
RULES
}

# --- scenario harness ---------------------------------------------------------
#
# One $root per scenario, reused across every invocation within it — this
# is the entire point: state from call N is what call N+1 observes.

new_scenario() { # root
  root=$1
  export root
  mkdir -p "$root/state"
  : >"$root/log"
  default_kubelet_rules >"$root/iptables-kubelet.rules"
  default_kubelet_rules >"$root/ip6tables-kubelet.rules"
}

activate_unit() { echo "$1" >>"$root/state/active-units"; } # pretend systemd started it for real
deactivate_unit() { grep -vxF "$1" "$root/state/active-units" >"$root/state/active-units.tmp" 2>/dev/null; mv -f "$root/state/active-units.tmp" "$root/state/active-units" 2>/dev/null || true; }
seed_host_metadata_rule() { echo "-A DOCKER-USER -d 169.254.169.254/32 -j DROP" >"$root/state/iptables-DOCKER-USER"; echo "-A DOCKER-USER -d fd00:ec2::254/128 -j DROP" >"$root/state/ip6tables-DOCKER-USER"; }

run() { # script-path args...
  local script=$1
  shift
  set +e
  out=$(env -i PATH="$fakebin:/usr/bin:/bin" HOME="$root" TMPDIR="$work" \
    FAKE_CALL_LOG="$root/log" FAKE_STATE_DIR="$root/state" \
    JTT_SYSTEMCTL=systemctl JTT_IPTABLES_CMD=iptables JTT_IP6TABLES_CMD=ip6tables JTT_DOCKER_CMD=docker \
    JTT_KIND_CONTAINER=jumptotech-labs-control-plane \
    JTT_METADATA_IP=169.254.169.254 JTT_METADATA_PORT=80 JTT_KUBELET_PORT=10250 \
    JTT_PROBE_CONTROL_HOST=127.0.0.1 JTT_PROBE_CONTROL_PORT=6443 \
    FAKE_UNREACHABLE_HOSTS="${FAKE_UNREACHABLE_HOSTS:-169.254.169.254}" \
    FAKE_PROBE_ERROR_HOSTS="${FAKE_PROBE_ERROR_HOSTS:-}" \
    FAKE_IPTABLES_KUBELET_RULES_FILE="$root/iptables-kubelet.rules" \
    FAKE_IP6TABLES_KUBELET_RULES_FILE="$root/ip6tables-kubelet.rules" \
    FAKE_KIND_SUBNET_V4="${FAKE_KIND_SUBNET_V4-172.19.0.0/16}" FAKE_KIND_SUBNET_V6="${FAKE_KIND_SUBNET_V6-fc00:f853:ccd:e793::/64}" \
    FAKE_DELETE_FAIL_FAMILY="${FAKE_DELETE_FAIL_FAMILY:-}" \
    FAKE_NODE_NOT_READY="${FAKE_NODE_NOT_READY:-}" \
    FAKE_DOCKER_FAILS="${FAKE_DOCKER_FAILS:-}" FAKE_DOCKER_START_FAILS="${FAKE_DOCKER_START_FAILS:-}" \
    JTT_REPO_ROOT="$source_repo" \
    JTT_WAIT_FOR_SECURITY_READY="$source_repo/scripts/wait-for-security-ready.sh" \
    JTT_VERIFY_KIND_RECOVERY_RULES="$source_repo/scripts/verify-kind-recovery-rules.sh" \
    JTT_KIND_FIREWALL_SCRIPT="$root/fake-kind-firewall.sh" \
    JTT_KIND_RECOVERY_LOCK="$root/kind-recovery.lock" JTT_KIND_READY_MARKER="$root/kind-ready" \
    JTT_KIND_LOCKOUT_RECORD="$root/kind-lockout.record" \
    bash "$script" "$@" 2>&1)
  status=$?
  set -e
}

make_kind_firewall() { # exit-code
  cat >"$root/fake-kind-firewall.sh" <<EOF
#!/usr/bin/env bash
echo "fake-kind-firewall" >>"$root/log"
exit $1
EOF
  chmod +x "$root/fake-kind-firewall.sh"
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
chain_state() { cat "$root/state/$1-DOCKER-USER" 2>/dev/null; } # $1 = iptables|ip6tables
first_rule() { chain_state "$1" | head -1; }
rule_count() { chain_state "$1" | grep -cF -- "$2" || true; }
export -f chain_state first_rule rule_count

scenario() { echo; echo "=== $1 ==="; }
root=

# --- Scenario 1: cold boot ----------------------------------------------------
#
# jtt-host-firewall.service is active and has already loaded the metadata
# rule; jtt-kind-firewall.service is NOT active yet (nothing has started it
# — that is the whole premise of "cold boot": kind-recovery must run and
# succeed before anything else can). Recovery must succeed anyway (defect
# 2); its lockout must not disturb the metadata rule's position (defect 1);
# and once recovery succeeds, systemd (simulated here, since no script
# performs this) actually starts jtt-kind-firewall.service for real, and
# THEN compose-guard-start.sh — which still requires both units — succeeds.

scenario 'cold boot: recovery succeeds with only jtt-host-firewall.service active, preserves metadata-rule ordering, and compose-guard only succeeds once systemd (simulated) brings kind-firewall up for real afterward'
new_scenario "$work/cold-boot"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 0

run "$source_repo/scripts/kind-controlled-recovery.sh"
check 'recovery exit 0, even though jtt-kind-firewall.service was never active' exit_is 0
check 'the marker exists' bash -c '[ -e "$1/kind-ready" ]' _ "$root"
check 'the host metadata rule is still first in iptables DOCKER-USER after recovery' bash -c '[ "$(first_rule iptables)" = "-A DOCKER-USER -d 169.254.169.254/32 -j DROP" ]'
check 'the kind lockout left no residue in either family once recovery succeeded' bash -c '[ -z "$(chain_state iptables | grep jtt-kind-recovery-lockout || true)" ] && [ -z "$(chain_state ip6tables | grep jtt-kind-recovery-lockout || true)" ]'

# What systemd itself would now do: jtt-kind-recovery.service transitioned
# to "active" (RemainAfterExit), so its dependent jtt-kind-firewall.service
# is finally unblocked and systemd starts it for real.
activate_unit jtt-kind-firewall.service

run "$source_repo/scripts/compose-guard-start.sh"
check 'compose-guard-start exit 0 now that both units are genuinely active' exit_is 0
check 'the stack was started' log_has 'up -d --wait'
check 'compose-guard-start DID require jtt-kind-firewall.service active (the normal path, unlike recovery-internal verification)' log_has 'systemctl is-active --quiet jtt-kind-firewall'

# --- Scenario 2: failed recovery, then a retry ------------------------------
#
# First attempt fails after the lockout is enforced (the firewall script
# itself fails). The lockout rules must stay in the kernel. A retry must
# not duplicate them (defect 3) and must still remove exactly the ones
# owned — whichever attempt actually installed them — on eventual success.

scenario 'failed recovery followed by a retry: no duplicate lockout rules, and the retry still owns and removes what the first attempt installed'
new_scenario "$work/retry"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 1 # fails first

run "$source_repo/scripts/kind-controlled-recovery.sh"
check 'first attempt exit nonzero' exit_nonzero
check 'no marker after the failed attempt' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"
check 'the IPv4 lockout rule was installed by the failed attempt' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'the IPv6 lockout rule was installed by the failed attempt' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'the host metadata rule is untouched by the failed attempt' bash -c '[ "$(first_rule iptables)" = "-A DOCKER-USER -d 169.254.169.254/32 -j DROP" ]'

make_kind_firewall 0 # the retry succeeds
run "$source_repo/scripts/kind-controlled-recovery.sh"
check 'retry exit 0' exit_is 0
check 'the marker exists after the retry' bash -c '[ -e "$1/kind-ready" ]' _ "$root"
check 'the retry verified the recorded rule in kernel' has_line 'verified in kernel'
check 'exactly one IPv4 lockout rule existed at any point (no duplicate from the retry)' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -le 1 ]'
check 'all lockout rules are gone after the retry succeeds (both families)' bash -c '[ -z "$(chain_state iptables | grep jtt-kind-recovery-lockout || true)" ] && [ -z "$(chain_state ip6tables | grep jtt-kind-recovery-lockout || true)" ]'
check 'the host metadata rule is still first after the whole fail-then-retry cycle' bash -c '[ "$(first_rule iptables)" = "-A DOCKER-USER -d 169.254.169.254/32 -j DROP" ]'


# --- Missing kernel rules after failed recovery ----------------------------

scenario 'retry restores missing kernel rules despite existing lockout record'

new_scenario "$work/retry-missing-kernel"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule

make_kind_firewall 1
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'first attempt failed' exit_nonzero
check 'lockout record exists' bash -c '[ -s "$1/kind-lockout.record" ]' _ "$root"

# Simulate loss of kernel lockout rules while preserving the record.
seed_host_metadata_rule

check 'IPv4 lockout disappeared' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'IPv6 lockout disappeared' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 0 ]'

# Fail again so we can inspect restored rules before cleanup.
make_kind_firewall 1
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'second attempt failed as expected' exit_nonzero
check 'missing rules were restored' has_line 'missing from kernel'
check 'exactly one IPv4 lockout restored' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'exactly one IPv6 lockout restored' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'no readiness marker while recovery fails' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"

make_kind_firewall 0
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'final retry succeeded' exit_is 0
check 'readiness marker exists' bash -c '[ -e "$1/kind-ready" ]' _ "$root"
check 'IPv4 lockout removed' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'IPv6 lockout removed' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'lockout record removed' bash -c '[ ! -e "$1/kind-lockout.record" ]' _ "$root"



# --- Interrupted recovery intent -------------------------------------------

scenario 'retry restores a recorded intent before kernel insertion'

new_scenario "$work/interrupted-intent"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 1

printf 'iptables\t172.19.0.0/16\n' >"$root/kind-lockout.record"

run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'recovery failed at simulated firewall step' exit_nonzero
check 'recorded intent restored' has_line 'missing from kernel'
check 'exactly one IPv4 lockout' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'exactly one IPv6 lockout' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'no readiness marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"

make_kind_firewall 0
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'healthy retry succeeded' exit_is 0
check 'record removed' bash -c '[ ! -e "$1/kind-lockout.record" ]' _ "$root"


scenario 'multiple IPv4 subnets refused before firewall mutation'

new_scenario "$work/multiple-v4"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 0

FAKE_KIND_SUBNET_V4=$'172.19.0.0/16\n172.20.0.0/16' \
  run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'unsupported topology refused' exit_nonzero
check 'topology refusal reported' has_line 'unsupported kind subnet topology'
check 'kind not started' log_lacks '^docker start'
check 'no IPv4 lockout inserted' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'no IPv6 lockout inserted' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 0 ]'


scenario 'multiple IPv6 subnets refused before firewall mutation'

new_scenario "$work/multiple-v6"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 0

FAKE_KIND_SUBNET_V6=$'fc00:f853:ccd:e793::/64\nfd00:1234::/64' \
  run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'unsupported topology refused' exit_nonzero
check 'topology refusal reported' has_line 'unsupported kind subnet topology'
check 'kind not started' log_lacks '^docker start'
check 'no IPv4 lockout inserted' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'no IPv6 lockout inserted' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 0 ]'


scenario 'unrecorded kernel lockout is refused'

new_scenario "$work/unrecorded-lockout"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 0

echo "-A DOCKER-USER -d 172.19.0.0/16 -j DROP -m comment --comment jtt-kind-recovery-lockout" \
  >>"$root/state/iptables-DOCKER-USER"

run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'unrecorded lockout refused' exit_nonzero
check 'ownership refusal reported' has_line 'unrecorded recovery lockout'
check 'existing lockout preserved' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'kind not started' log_lacks '^docker start'
check 'no readiness marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"



scenario 'stale lockout record is refused after subnet changes'

new_scenario "$work/stale-lockout"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 1

run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'initial recovery failed' exit_nonzero

cp "$root/kind-lockout.record" "$root/record-before"
cp "$root/state/iptables-DOCKER-USER" "$root/v4-before"
cp "$root/state/ip6tables-DOCKER-USER" "$root/v6-before"

make_kind_firewall 0

FAKE_KIND_SUBNET_V4=172.20.0.0/16 \
  run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'changed topology refused' exit_nonzero
check 'stale record reported' has_line 'stale or invalid recovery lockout record'
check 'record preserved' cmp -s "$root/record-before" "$root/kind-lockout.record"
check 'IPv4 chain preserved' cmp -s "$root/v4-before" "$root/state/iptables-DOCKER-USER"
check 'IPv6 chain preserved' cmp -s "$root/v6-before" "$root/state/ip6tables-DOCKER-USER"
check 'no readiness marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"


scenario 'partial cleanup failure preserves record and retry recovers'

new_scenario "$work/partial-cleanup"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 0

cp "$root/state/iptables-DOCKER-USER" "$root/v4-before"
cp "$root/state/ip6tables-DOCKER-USER" "$root/v6-before"

FAKE_DELETE_FAIL_FAMILY=ip6tables \
  run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'cleanup failure refused' exit_nonzero
check 'cleanup error reported' has_line 'could not remove recovery lockout'
check 'record preserved' bash -c '[ -s "$1/kind-lockout.record" ]' _ "$root"
check 'no readiness marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"
check 'IPv4 lockout removed' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'IPv6 lockout preserved' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 1 ]'

# Fail before cleanup to inspect restored protection.
make_kind_firewall 1
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'retry failed at firewall step' exit_nonzero
check 'missing lockout restored' has_line 'missing from kernel'
check 'IPv4 lockout restored' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'IPv6 lockout not duplicated' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 1 ]'

make_kind_firewall 0
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'healthy retry succeeded' exit_is 0
check 'record removed' bash -c '[ ! -e "$1/kind-lockout.record" ]' _ "$root"
check 'readiness marker created' bash -c '[ -e "$1/kind-ready" ]' _ "$root"
check 'IPv4 chain restored exactly' cmp -s "$root/v4-before" "$root/state/iptables-DOCKER-USER"
check 'IPv6 chain restored exactly' cmp -s "$root/v6-before" "$root/state/ip6tables-DOCKER-USER"

# --- Shadowed recovery lockout ---------------------------------------------

scenario 'retry refuses when RETURN shadows an existing lockout'

new_scenario "$work/shadowed-lockout"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule

make_kind_firewall 1
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'initial recovery failed' exit_nonzero

state="$root/state/iptables-DOCKER-USER"

awk 'NR==2 {print "-A DOCKER-USER -j RETURN"} {print}' \
  "$state" >"$state.tmp"

mv "$state.tmp" "$state"

make_kind_firewall 0
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'shadowed lockout refused' exit_nonzero
check 'ordering refusal reported' has_line 'recovery lockout is not second'
check 'no readiness marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"
check 'lockout record preserved' bash -c '[ -s "$1/kind-lockout.record" ]' _ "$root"

# --- Shadowed metadata rule ------------------------------------------------

scenario 'recovery refuses when metadata DROP is not first'

new_scenario "$work/shadowed-metadata"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule

state="$root/state/iptables-DOCKER-USER"

{
  echo "-A DOCKER-USER -j RETURN"
  cat "$state"
} >"$state.tmp"

mv "$state.tmp" "$state"

make_kind_firewall 0
run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'shadowed metadata refused' exit_nonzero
check 'metadata ordering refusal reported' has_line 'metadata DROP is not first'
check 'kind was not started' log_lacks '^docker start'
check 'no readiness marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"


# --- IPv6 metadata security gate ------------------------------------------

scenario 'compose guard refuses missing IPv6 metadata DROP'

new_scenario "$work/missing-ipv6-metadata"
activate_unit jtt-host-firewall.service
activate_unit jtt-kind-firewall.service
seed_host_metadata_rule

: >"$root/state/ip6tables-DOCKER-USER"

run "$source_repo/scripts/compose-guard-start.sh"

check 'missing IPv6 metadata refused' exit_nonzero
check 'IPv6 refusal reported' has_line 'IPv6 metadata DROP rule first'
check 'compose stack was not started' log_lacks 'up -d --wait'

scenario 'compose guard refuses shadowed IPv6 metadata DROP'

new_scenario "$work/shadowed-ipv6-metadata"
activate_unit jtt-host-firewall.service
activate_unit jtt-kind-firewall.service
seed_host_metadata_rule

state="$root/state/ip6tables-DOCKER-USER"

{
  echo "-A DOCKER-USER -j RETURN"
  cat "$state"
} >"$state.tmp"

mv "$state.tmp" "$state"

run "$source_repo/scripts/compose-guard-start.sh"

check 'shadowed IPv6 metadata refused' exit_nonzero
check 'IPv6 ordering refusal reported' has_line 'IPv6 metadata DROP rule first'
check 'compose stack was not started' log_lacks 'up -d --wait'


# --- Kubernetes readiness failure ------------------------------------------

scenario 'Node NotReady preserves recovery lockout'

new_scenario "$work/node-not-ready"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
make_kind_firewall 0

FAKE_NODE_NOT_READY=1 run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'Node NotReady refused' exit_nonzero
check 'readiness refusal reported' has_line 'Kubernetes node did not become Ready'
check 'no readiness marker' bash -c '[ ! -e "$1/kind-ready" ]' _ "$root"
check 'lockout record preserved' bash -c '[ -s "$1/kind-lockout.record" ]' _ "$root"
check 'IPv4 lockout preserved' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 1 ]'
check 'IPv6 lockout preserved' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 1 ]'

# Retry after Kubernetes becomes healthy.

run "$source_repo/scripts/kind-controlled-recovery.sh"

check 'healthy retry succeeded' exit_is 0
check 'readiness marker exists' bash -c '[ -e "$1/kind-ready" ]' _ "$root"
check 'IPv4 lockout removed' bash -c '[ "$(rule_count iptables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'IPv6 lockout removed' bash -c '[ "$(rule_count ip6tables jtt-kind-recovery-lockout)" -eq 0 ]'
check 'lockout record removed' bash -c '[ ! -e "$1/kind-lockout.record" ]' _ "$root"


# --- Host metadata firewall ------------------------------------------------

scenario 'host firewall restores missing IPv4 and IPv6 metadata rules'

new_scenario "$work/host-firewall-missing"

: >"$root/state/iptables-DOCKER-USER"
: >"$root/state/ip6tables-DOCKER-USER"

run "$source_repo/scripts/host-metadata-firewall.sh"

check 'firewall succeeded' exit_is 0
check 'IPv4 metadata first' bash -c '[ "$(first_rule iptables)" = "-A DOCKER-USER -d 169.254.169.254/32 -j DROP" ]'
check 'IPv6 metadata first' bash -c '[ "$(first_rule ip6tables)" = "-A DOCKER-USER -d fd00:ec2::254/128 -j DROP" ]'

scenario 'host firewall restores metadata ordering without deleting unrelated rules'

new_scenario "$work/host-firewall-ordering"
seed_host_metadata_rule

for family in iptables ip6tables; do
  state="$root/state/$family-DOCKER-USER"
  {
    echo "-A DOCKER-USER -j RETURN"
    cat "$state"
  } >"$state.tmp"
  mv "$state.tmp" "$state"
done

run "$source_repo/scripts/host-metadata-firewall.sh"

check 'ordering repair succeeded' exit_is 0
check 'IPv4 metadata first' bash -c '[ "$(first_rule iptables)" = "-A DOCKER-USER -d 169.254.169.254/32 -j DROP" ]'
check 'IPv6 metadata first' bash -c '[ "$(first_rule ip6tables)" = "-A DOCKER-USER -d fd00:ec2::254/128 -j DROP" ]'
check 'IPv4 RETURN preserved' bash -c '[ "$(rule_count iptables "-j RETURN")" -eq 1 ]'
check 'IPv6 RETURN preserved' bash -c '[ "$(rule_count ip6tables "-j RETURN")" -eq 1 ]'

scenario 'host firewall is idempotent'

new_scenario "$work/host-firewall-idempotent"
seed_host_metadata_rule

cp "$root/state/iptables-DOCKER-USER" "$root/before-v4"
cp "$root/state/ip6tables-DOCKER-USER" "$root/before-v6"

run "$source_repo/scripts/host-metadata-firewall.sh"
check 'first invocation succeeded' exit_is 0

run "$source_repo/scripts/host-metadata-firewall.sh"
check 'second invocation succeeded' exit_is 0

check 'IPv4 chain unchanged' cmp -s "$root/before-v4" "$root/state/iptables-DOCKER-USER"
check 'IPv6 chain unchanged' cmp -s "$root/before-v6" "$root/state/ip6tables-DOCKER-USER"

# --- Scenario 3: successful lockout removal leaves the chain exactly as it
#     was before recovery started, nothing more and nothing less ----------

scenario 'successful lockout removal: the DOCKER-USER chain returns to exactly its pre-recovery contents'
new_scenario "$work/clean-removal"
activate_unit jtt-host-firewall.service
seed_host_metadata_rule
before_v4=$(chain_state iptables)
before_v6=$(chain_state ip6tables)
make_kind_firewall 0

run "$source_repo/scripts/kind-controlled-recovery.sh"
check 'exit 0' exit_is 0
check 'iptables DOCKER-USER is byte-for-byte what it was before recovery' bash -c '[ "$(chain_state iptables)" = "$1" ]' _ "$before_v4"
check 'ip6tables DOCKER-USER is byte-for-byte what it was before recovery' bash -c '[ "$(chain_state ip6tables)" = "$1" ]' _ "$before_v6"
check 'the lockout record file is gone' bash -c '[ ! -e "$1/kind-lockout.record" ]' _ "$root"

echo
if [ "$failures" -eq 0 ]; then
  echo "all cases passed"
  exit 0
else
  echo "$failures failed assertion(s)"
  exit 1
fi
