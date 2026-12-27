#!/usr/bin/env bash
#
# The production-host scripts' decisions, with no host, daemon, cluster or
# network: scripts/production-preflight.sh, scripts/private-beta-smoke.sh and
# scripts/host-capacity-sample.sh.
#
#   bash scripts/test-production-host-scripts.sh   (make test-production-host; CI `gates`)
#
# `docker`, `kind`, `kubectl`, `curl`, `npx`, `git`, `ss`, `df`, `uname` and
# friends are fakes driven by FAKE_* variables, against a fixture checkout built
# in a temporary directory. Each case proves one decision: a healthy host passes,
# and each unsafe state is a FAIL (never a WARN or a silent skip).
#
# Three properties are asserted on every run:
#
#   · no secret sentinel from the fixture .env appears in any output or report;
#   · every docker/kubectl invocation is a read-only verb — the scripts change
#     nothing on a production host;
#   · a MANUAL CHECK REQUIRED line is never counted as a PASS.
#
# What this cannot prove — that the checks agree with a real host — is the
# first real run on one (docs/development/production-host-readiness.md §20).
set -Eeuo pipefail
set +x

source_repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
real_node=$(command -v node)
work=$(mktemp -d "${TMPDIR:-/tmp}/jtt-production-host-test.XXXXXX")
# Unix socket paths are limited to ~104 bytes, which a macOS TMPDIR exceeds.
sockets=$(mktemp -d /tmp/jttph.XXXXXX)
# JTT_TEST_KEEP=1 keeps every case's output (case-*/output) for debugging.
if [ "${JTT_TEST_KEEP:-}" = 1 ]; then
  trap 'echo "kept $work"' EXIT
else
  trap 'rm -rf "$work" "$sockets"' EXIT
fi
fakebin=$work/bin
mkdir -p "$fakebin"

# --- fakes ------------------------------------------------------------------------------

cat >"$fakebin/uname" <<'FAKE'
#!/usr/bin/env bash
case ${1:-} in
  -s) echo "${FAKE_UNAME_S:-Linux}" ;;
  -m) echo "${FAKE_UNAME_M:-x86_64}" ;;
  -r) echo 6.8.0-fake ;;
  *) echo "${FAKE_UNAME_S:-Linux}" ;;
esac
FAKE

cat >"$fakebin/nproc" <<'FAKE'
#!/usr/bin/env bash
echo 8
FAKE

cat >"$fakebin/timedatectl" <<'FAKE'
#!/usr/bin/env bash
echo "${FAKE_NTP:-yes}"
FAKE

cat >"$fakebin/df" <<'FAKE'
#!/usr/bin/env bash
path=${!#}
device=/dev/data
case $path in "$FAKE_DOCKER_ROOT"*) device=/dev/docker ;; esac
[ -n "${FAKE_DF_SAME_DEVICE-}" ] && device=/dev/shared
size=100000000
avail=$((size * ${FAKE_DF_PCT:-40} / 100))
echo 'Filesystem 1024-blocks Used Available Capacity Mounted on'
echo "$device $size $((size - avail)) $avail $((100 - ${FAKE_DF_PCT:-40}))% /"
FAKE

cat >"$fakebin/ss" <<'FAKE'
#!/usr/bin/env bash
[ -z "${FAKE_SS_BROKEN-}" ] || exit 1
[ -n "${FAKE_SS_NO_SSH-}" ] || echo 'LISTEN 0 4096 0.0.0.0:22 0.0.0.0:*'
echo 'LISTEN 0 4096 127.0.0.1:16443 0.0.0.0:*'
if [ -n "${FAKE_SS_EXTRA-}" ]; then printf '%s\n' "$FAKE_SS_EXTRA"; fi
FAKE

cat >"$fakebin/git" <<'FAKE'
#!/usr/bin/env bash
while [ "${1:-}" = -C ]; do shift 2; done
case ${1:-} in
  rev-parse) [ -z "${FAKE_KIND_BROKEN-}" ] || true; echo 0123456789abcdef0123456789abcdef01234567 ;;
  describe) exit 1 ;;
  status) [ -z "${FAKE_GIT_STATUS_BROKEN-}" ] || exit 128; printf '%s' "${FAKE_GIT_DIRTY-}" ;;
  *) exit 1 ;;
esac
FAKE

cat >"$fakebin/kind" <<'FAKE'
#!/usr/bin/env bash
case "$*" in
  'get clusters') [ -n "${FAKE_NO_CLUSTER-}" ] || echo jumptotech-labs ;;
  version) [ -z "${FAKE_KIND_BROKEN-}" ] || exit 1; echo 'kind v0.31.0 go1.25.5 linux/amd64' ;;
  *) exit 1 ;;
esac
FAKE

cat >"$fakebin/kubectl" <<'FAKE'
#!/usr/bin/env bash
{ printf 'kubectl'; printf ' %s' "$@"; printf '\n'; } >>"$FAKE_LOG"
args="$*"
case $args in
  'version --client') echo 'Client Version: v1.34.2' ;;
  'get nodes --no-headers') [ -z "${FAKE_KUBE_DOWN-}" ] || exit 1; echo "jumptotech-labs-control-plane ${FAKE_NODE_STATE:-Ready} control-plane 1d v1.34.0" ;;
  get\ --raw\ *configz) echo "{\"kubeletconfig\":{\"seccompDefault\":${FAKE_SECCOMP:-true}}}" ;;
  'get validatingadmissionpolicies -o name')
    for p in jumptotech-deny-clusterrole-bindings jumptotech-protect-managed-resources jumptotech-require-pod-security jumptotech-deny-service-external-ips jumptotech-bound-namespace-teardown; do
      [ "$p" = "${FAKE_MISSING_POLICY-}" ] || echo "validatingadmissionpolicy.admissionregistration.k8s.io/$p"
    done
    ;;
  '-n kube-system get configmap jumptotech-network-policy-enforcement'*)
    [ -z "${FAKE_NO_ATTESTATION-}" ] || exit 1
    at=$("$REAL_NODE" -e 'console.log(new Date(Date.now() - Number(process.argv[1]) * 1000).toISOString())' "${FAKE_ATT_AGE:-3600}")
    printf '%s %s %s %s' "${FAKE_ATT_VERDICT:-PASS}" "${FAKE_ATT_DIGEST:-digest-abc}" "${FAKE_ATT_UID:-uid-1}" "$at"
    ;;
  'get namespace kube-system'*) printf uid-1 ;;
  'get pods -A --no-headers') printf 'a\nb\nc\n' ;;
  *) echo "fake kubectl: unexpected: $args" >&2; exit 1 ;;
esac
FAKE

cat >"$fakebin/node" <<'FAKE'
#!/usr/bin/env bash
case ${1:-} in
  -v) echo "${FAKE_NODE_VERSION:-v22.23.2}" ;;
  scripts/check-secret-distribution.mjs) exit "${FAKE_SECRETS_CHECK:-0}" ;;
  *) exec "$REAL_NODE" "$@" ;;
esac
FAKE

cat >"$fakebin/npx" <<'FAKE'
#!/usr/bin/env bash
{ printf 'npx'; printf ' %s' "$@"; printf '\n'; } >>"$FAKE_LOG"
case "${2:-}" in
  scripts/production-config-check.ts)
    if [ -n "${FAKE_CONFIG_CRASH-}" ]; then echo 'Error: Cannot find module scripts/lib.ts' >&2; exit 124; fi
    echo 'PASS   compose.services  8 services'
    [ -z "${FAKE_CONFIG_FAIL-}" ] || echo 'FAIL   capacity.beta-contract  MAX_ACTIVE_SESSIONS resolves to 20, not the proven 5'
    [ -z "${FAKE_CONFIG_WARN-}" ] || echo 'WARN   backup.status-dir  BACKUP_STATUS_DIR is the in-checkout default'
    echo "INFO   attestation.expected-digest  ${FAKE_EXPECTED_DIGEST:-digest-abc}"
    [ -z "${FAKE_CONFIG_FAIL-}" ] || exit 1
    ;;
  scripts/tls-check.ts) exit "${FAKE_TLS_STATUS:-0}" ;;
  *) echo "fake npx: unexpected: $*" >&2; exit 1 ;;
esac
FAKE

cat >"$fakebin/curl" <<'FAKE'
#!/usr/bin/env bash
url= write_out= headers_to_stdout=0 method=GET
request_headers=()
while [ $# -gt 0 ]; do
  case $1 in
    -w) write_out=$2; shift 2 ;;
    -o | --max-time | --proto | --resolve | --data | --connect-timeout) shift 2 ;;
    -H) request_headers+=("$2"); shift 2 ;;
    -D) headers_to_stdout=1; shift 2 ;;
    -X) method=$2; shift 2 ;;
    -*) shift ;;
    *) url=$1; shift ;;
  esac
done
{ printf 'curl %s %s' "$method" "$url"; printf ' [%s]' "${request_headers[@]+"${request_headers[@]}"}"; printf '\n'; } >>"$FAKE_LOG"
code=200 location= body='<!doctype html><title>JumpToTech Labs</title>'
case $url in
  telnet://*)
    port=${url##*:}
    # Like real curl: an open port that waits for the client to speak runs into
    # --max-time (28) after connecting; a refused one fails to connect (7).
    for open in ${FAKE_OPEN_PORTS-}; do
      if [ "$open" = "$port" ]; then [ -z "$write_out" ] || printf '0.000412'; exit 28; fi
    done
    [ -z "$write_out" ] || printf '0.000000'
    exit 7
    ;;
  http://labs.test.invalid/*) code=${FAKE_REDIRECT_CODE:-301}; location="https://labs.test.invalid${url#http://labs.test.invalid}" ;;
  https://labs.test.invalid/) code=${FAKE_ROOT_CODE:-200} ;;
  https://labs.test.invalid/auth/config) body=${FAKE_AUTH_CONFIG:-'{"ok":true,"data":{"mode":"oidc","signInAvailable":true}}'} ;;
  https://labs.test.invalid/auth/login) code=302; location=${FAKE_LOGIN_LOCATION:-https://idp.test.invalid/authorize?state=x} ;;
  https://labs.test.invalid/api/*)
    code=401 body='{"ok":false,"error":{"code":"AUTH_REQUIRED"}}'
    for header in "${request_headers[@]+"${request_headers[@]}"}"; do
      case $header in "Authorization: Developer"*) [ -z "${FAKE_DEV_AUTH_OPEN-}" ] || code=200 ;; esac
    done
    ;;
  https://labs.test.invalid/internal/*) [ -z "${FAKE_INTERNAL_OPEN-}" ] || body='{"ok":false,"error":{"message":"This endpoint is for internal service use only."}}' ;;
  https://labs.test.invalid/metrics) [ -z "${FAKE_METRICS_OPEN-}" ] || body='# HELP jtt_up x' ;;
esac
[ "${FAKE_TLS_BROKEN-}" = 1 ] && [ "${url#https://}" != "$url" ] && exit 60
if [ $headers_to_stdout -eq 1 ]; then
  printf 'HTTP/1.1 %s\r\n' "$code"
  [ -n "${FAKE_NO_HSTS-}" ] || printf 'strict-transport-security: max-age=31536000\r\n'
  printf '\r\n'
fi
if [ -n "$write_out" ]; then
  out=${write_out//%\{http_code\}/$code}
  out=${out//%\{redirect_url\}/$location}
  printf '%s' "$out"
elif [ $headers_to_stdout -eq 0 ]; then
  printf '%s' "$body"
fi
FAKE

cat >"$fakebin/docker" <<'FAKE'
#!/usr/bin/env bash
{ printf 'docker'; printf ' %s' "$@"; printf '\n'; } >>"$FAKE_LOG"
if [ -n "${FAKE_DOCKER_DOWN-}" ] && [ "${1:-}" != compose ]; then exit 1; fi
if [ -n "${FAKE_DOCKER_HANG-}" ]; then exec sleep 600; fi
services='postgres api terminal sandboxd web prometheus alertmanager grafana'
promql() {
  case $1 in
    up)
      for job in api terminal sandboxd; do
        value=1; [ "$job" = "${FAKE_TARGET_DOWN-}" ] && value=0
        echo "up{instance=\"$job:9400\", job=\"$job\"} => $value @[1726488000]"
      done
      ;;
    'ALERTS{alertstate="firing"}')
      [ -n "${FAKE_NO_WATCHDOG-}" ] || echo 'ALERTS{alertname="Watchdog", alertstate="firing", severity="none"} => 1 @[1]'
      [ -z "${FAKE_FIRING-}" ] || echo "ALERTS{alertname=\"$FAKE_FIRING\", alertstate=\"firing\"} => 1 @[1]"
      ;;
    jtt_sessions_capacity_limit) echo "jtt_sessions_capacity_limit{service=\"api\"} => ${FAKE_CAPACITY:-5} @[1]" ;;
    jtt_sessions_per_student_limit) echo 'jtt_sessions_per_student_limit{service="api"} => 1 @[1]' ;;
    'sum(jtt_sessions_active)') echo '{} => 0 @[1]' ;;
    jtt_network_isolation_attestation_valid) echo "jtt_network_isolation_attestation_valid{service=\"api\"} => ${FAKE_ATTESTED:-1} @[1]" ;;
    'jtt:tls_certificate_expiry:seconds / 86400') echo "{service=\"api\"} => ${FAKE_CERT_DAYS:-60.5} @[1]" ;;
    'jtt:backup_age:seconds{operation="backup"}') [ -n "${FAKE_NO_BACKUP-}" ] || echo "{operation=\"backup\"} => ${FAKE_BACKUP_AGE:-3600} @[1]" ;;
    'jtt:backup_age:seconds{operation="verify"}') echo '{operation="verify"} => 86400 @[1]' ;;
    jtt_backup_last_success_offhost) echo "jtt_backup_last_success_offhost{operation=\"backup\"} => ${FAKE_OFFHOST:-1} @[1]" ;;
    jtt_build_info)
      for svc in api terminal sandboxd; do
        commit=${FAKE_BUILD_COMMIT-0123456789ab}
        [ "$svc" = "${FAKE_STALE_SERVICE-}" ] && commit=fedcba987654
        echo "jtt_build_info{commit=\"$commit\", instance=\"$svc:9400\", job=\"$svc\", node_version=\"v22\", service=\"$svc\", version=\"0.1.0\"} => 1 @[1]"
      done
      ;;
    *) echo "fake promql: unexpected $1" >&2; return 1 ;;
  esac
}
case ${1:-} in
  info)
    case "$*" in
      info) exit 0 ;;
      *OSType*) echo linux ;;
      *CgroupVersion*) echo 2 ;;
      *CgroupDriver*) echo systemd ;;
      *SecurityOptions*) [ -z "${FAKE_SECOPTS_BROKEN-}" ] || exit 1; echo '["name=apparmor","name=seccomp,profile=builtin"]' ;;
      *DockerRootDir*) echo "$FAKE_DOCKER_ROOT" ;;
      *NCPU*) echo 8 ;;
    esac
    ;;
  version) echo 28.4.0 ;;
  network)
    case "$*" in
      'network inspect kind') [ -z "${FAKE_NO_KIND_NETWORK-}" ] ;;
      *Internal*) echo "${FAKE_DB_INTERNAL:-true}" ;;
      *) exit 1 ;;
    esac
    ;;
  image)
    for missing in ${FAKE_MISSING_IMAGES-}; do [ "$missing" = "$3" ] && exit 1; done
    case "$3" in
      *-tf014|custom:dedicated)
        printf 'sha256:%064d %s %s %s 0 0 mirror %s\n' "${FAKE_TF_ID:-2}" "${FAKE_TF_PLATFORM:-linux/amd64}" "${FAKE_TF_USER:-student}" "${FAKE_TF_PROFILE:-experimental-004-tf014}" "${FAKE_TF_MODE:-offline}" ;;
      *lab-terraform*) printf 'sha256:%064d linux/amd64 student experimental-004-standard 0 0 mirror offline\n' 1 ;;
    esac
    exit 0 ;;
  ps)
    case "$*" in
      *publish=443*) printf '%s' "${FAKE_PUBLISH_443-}" ;;
      *publish=80*) printf '%s' "${FAKE_PUBLISH_80-}" ;;
      *'{{.Names}}|{{.Ports}}'*)
        [ -z "${FAKE_PS_PORTS_BROKEN-}" ] || exit 1
        echo 'jumptotech-labs-web-1|0.0.0.0:443->8443/tcp, [::]:443->8443/tcp, 0.0.0.0:80->8080/tcp, [::]:80->8080/tcp'
        echo 'jumptotech-labs-prometheus-1|127.0.0.1:3001->3000/tcp'
        echo 'jumptotech-labs-sandboxd-1|4002/tcp'
        echo 'jumptotech-labs-control-plane|127.0.0.1:16443->6443/tcp'
        echo 'jtt-lab-0123abcd|'
        if [ -n "${FAKE_HOST_PORTS-}" ]; then printf '%s\n' "$FAKE_HOST_PORTS"; fi
        ;;
      *) echo id-api ;;
    esac
    ;;
  inspect)
    case "$*" in
      *RestartCount*) [ -z "${FAKE_INSPECT_BROKEN-}" ] || exit 1; echo "${FAKE_RESTARTS:-0} ${FAKE_RESTART_POLICY:-on-failure} ${FAKE_RESTART_MAX_RETRY:-5}" ;;
      *'{{.HostConfig.RestartPolicy.Name}}'*) echo "${FAKE_PROJECT_POLICY:-no}" ;;
      *'{{.Name}}'*) echo "/jumptotech-labs-${!##id-}-1" ;;
      *Networks*) echo 'jumptotech-labs-database ' ;;
      *) exit 1 ;;
    esac
    ;;
  port)
    case $2 in
      id-web) printf '8443/tcp -> 0.0.0.0:443\n8443/tcp -> [::]:443\n8080/tcp -> 0.0.0.0:80\n8080/tcp -> [::]:80\n' ;;
      id-prometheus) printf '3000/tcp -> 127.0.0.1:3001\n' ;;
      id-postgres) [ -z "${FAKE_POSTGRES_PUBLISHED-}" ] || printf '5432/tcp -> 127.0.0.1:5432\n' ;;
      jumptotech-labs-control-plane)
        [ -z "${FAKE_KIND_API_UNREADABLE-}" ] || exit 1
        printf '%s\n' "${FAKE_KIND_API_BINDINGS:-6443/tcp -> 127.0.0.1:16443}"
        ;;
    esac
    ;;
  stats) printf 'jumptotech-labs-api-1|1.50%%|211.4MiB / 7.6GiB|40\njumptotech-labs-postgres-1|0.20%%|1.1GiB / 7.6GiB|12\n' ;;
  events) [ -z "${FAKE_OOM-}" ] || printf '%s\n' $FAKE_OOM ;;
  compose)
    [ -z "${FAKE_COMPOSE_DOWN-}" ] || { echo 'no configuration file provided: not found' >&2; exit 1; }
    shift
    while [ $# -gt 0 ]; do
      case $1 in -f | --profile) shift 2 ;; *) break ;; esac
    done
    case ${1:-} in
      version) echo 2.39.2 ;;
      ps)
        if [ "${2:-}" = -q ]; then
          if [ -n "${3:-}" ]; then echo "id-$3"; else for s in $services; do echo "id-$s"; done; fi
        else
          for s in $services; do
            health=healthy
            case $s in prometheus | alertmanager | grafana) health= ;; esac
            [ "$s" = "${FAKE_UNHEALTHY-}" ] && health=unhealthy
            [ "$s" = "${FAKE_MISSING_SERVICE-}" ] && continue
            echo "$s|running|$health|jumptotech-labs-$s-1"
          done
        fi
        ;;
      exec)
        shift 2 # exec -T
        service=$1
        shift
        case "$service $*" in
          'prometheus promtool query instant'*) [ -z "${FAKE_PROM_DOWN-}" ] || exit 1; promql "${!#}" ;;
          'prometheus wget'*) echo '{"commit":"x","database": "ok","version":"11.2.0"}' ;;
          'alertmanager amtool'*) exit 0 ;;
          'postgres sh'*) exit 0 ;;
          *'/readyz'*)
            [ "$service" != "${FAKE_NOT_READY-}" ] || { echo 503; exit 1; }
            echo 200
            ;;
          'api node -e'*'/health'*)
            echo '{"ok":true,"data":{"service":"api","status":"ok","labsLoaded":114,"labLoadErrors":[],"providers":[{"provider":"kubernetes","registered":true,"available":true},{"provider":"linux","registered":true,"available":true},{"provider":"docker","registered":true,"available":'"${FAKE_DOCKER_PROVIDER:-true}"',"reason":"sandboxd runtime unreachable"},{"provider":"aws","registered":true,"available":false,"reason":"architecture only"}],"sessions":{"active":0,"maxActive":'"${FAKE_CAPACITY:-5}"'},"progress":{"store":"postgres","ok":true,"durable":true}}}'
            ;;
          *) echo "fake docker compose exec: unexpected $service $*" >&2; exit 1 ;;
        esac
        ;;
      *) echo "fake docker compose: unexpected $*" >&2; exit 1 ;;
    esac
    ;;
  *) echo "fake docker: unexpected $1" >&2; exit 1 ;;
esac
FAKE

chmod +x "$fakebin"/*

# --- fixture checkout ---------------------------------------------------------------------

sentinel() { printf 'sentinel%s%s' "$1" "$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"; }
secret_names=(TERMINAL_SESSION_SECRET INTERNAL_SERVICE_SECRET NAMESPACE_DERIVATION_SECRET SANDBOXD_ATTACH_SECRET
  SANDBOXD_RUNTIME_SECRET SANDBOXD_DOCKER_SECRET OIDC_CLIENT_SECRET POSTGRES_PASSWORD OBSERVABILITY_SCRAPE_TOKEN GRAFANA_ADMIN_PASSWORD)

fixture() {
  local root=$work/case-$1
  rm -rf "$root"
  (
    umask 022
    mkdir -p "$root/repo/scripts" "$root/repo/labs/linux" "$root/repo/node_modules/.bin" \
      "$root/repo/infrastructure/observability/prometheus" "$root/repo/infrastructure/observability/grafana/provisioning" \
      "$root/repo/infrastructure/observability/alertmanager/secrets" "$root/repo/infrastructure/observability/secrets" \
      "$root/repo/infrastructure/docker/nginx/tls" "$root/repo/infrastructure/docker/nginx/acme-webroot" \
      "$root/repo/infrastructure/kind/generated" "$root/docker-root" "$root/backups/postgres" "$root/backups/status" "$root/proc"
    cp "$source_repo/scripts/production-preflight.sh" "$source_repo/scripts/private-beta-smoke.sh" \
      "$source_repo/scripts/host-capacity-sample.sh" "$source_repo/scripts/production-host-lib.sh" \
      "$source_repo/scripts/refuse-on-production.sh" "$root/repo/scripts/"
    printf '#!/bin/sh\nexit 0\n' >"$root/repo/node_modules/.bin/tsx"
    chmod +x "$root/repo/node_modules/.bin/tsx"
    # Fixture only. The cryptographic verifier has a separate real-key suite.
    mkdir -p "$root/repo/release-tf005"
    echo 'import sys; sys.exit(0 if sys.argv[1] == "production" else 1)' >"$root/repo/release-tf005/attest.py"
    mkdir -p "$root/repo/labs/terraform/tf-014-dynamic-blocks"
    echo 'id: TF-014' >"$root/repo/labs/terraform/tf-014-dynamic-blocks/lab.yaml"
    echo 'id: LINUX-001' >"$root/repo/labs/linux/lab.yaml"
    echo 'global: {}' >"$root/repo/infrastructure/observability/prometheus/prometheus.yml"
    echo 'apiVersion: 1' >"$root/repo/infrastructure/observability/grafana/provisioning/datasources.yml"
    echo 'route: {}' >"$root/repo/infrastructure/observability/alertmanager/alertmanager.yml"
    echo 'server {}' >"$root/repo/infrastructure/docker/nginx/web-tls.conf"
    echo 'acme' >"$root/repo/infrastructure/docker/nginx/acme-webroot/README.md"
    echo 'CERTIFICATE' >"$root/repo/infrastructure/docker/nginx/tls/fullchain.pem"
    echo 'KEY' >"$root/repo/infrastructure/docker/nginx/tls/privkey.pem"
    chmod 600 "$root/repo/infrastructure/docker/nginx/tls/privkey.pem"
    echo '      DOCKER_SANDBOX_IMAGE: ${DOCKER_SANDBOX_IMAGE:-docker:27-dind}' >"$root/repo/docker-compose.runtime.yml"
    printf 'clusters:\n- cluster:\n    server: https://jumptotech-labs-control-plane:6443\n' >"$root/repo/infrastructure/kind/generated/kubeconfig-internal.yaml"
    printf 'clusters: []\n' >"$root/repo/infrastructure/kind/generated/kubeconfig-host-jumptotech-labs.yaml"
    printf 'MemTotal: 16000000 kB\nMemAvailable: 12000000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n' >"$root/proc/meminfo"
    printf '0.50 0.40 0.30 1/200 999\n' >"$root/proc/loadavg"
    printf 'cpu  1000 0 500 8000 300 0 50 150 0 0\ncpu0 1000 0 500 8000 300 0 50 150 0 0\n' >"$root/proc/stat"
    mkdir -p "$root/proc/pressure"
    printf 'some avg10=0.00 avg60=1.25 avg300=0.50 total=100\n' >"$root/proc/pressure/cpu"
    printf 'some avg10=0.00 avg60=3.50 avg300=0.50 total=100\nfull avg10=0.00 avg60=0.10 avg300=0.00 total=10\n' >"$root/proc/pressure/memory"
    printf 'some avg10=0.00 avg60=0.75 avg300=0.50 total=100\n' >"$root/proc/pressure/io"
    printf 'pgfault 12345\noom_kill 2\n' >"$root/proc/vmstat"
    {
      echo '17 3 * * * jtt-ops BACKUP_COPY_HOOK=/usr/local/sbin/copy scripts/db-backup.sh'
      echo '17 5 * * 0 jtt-ops scripts/db-restore.sh --verify-only /srv/backups/newest.dump'
    } >"$root/cron"
  )
  chmod 750 "$root/repo"
  chmod 700 "$root/backups/postgres"
  chmod 755 "$root/backups/status"
  python3 -c 'import socket, sys; socket.socket(socket.AF_UNIX).bind(sys.argv[1])' "$sockets/$1.sock"
  ln -s "$sockets/$1.sock" "$root/docker.sock"

  : >"$root/secret-values"
  {
    for name in "${secret_names[@]}"; do
      value=$(sentinel "$name")
      # Outside the checkout, so nothing under test can read it.
      printf '%s\n' "$value" >>"$root/secret-values"
      printf '%s=%s\n' "$name" "$value"
    done
    printf 'TERRAFORM_SANDBOX_IMAGE_ID=sha256:%064d\nTERRAFORM_TF014_SANDBOX_IMAGE_ID=sha256:%064d\n' 1 2
    cat <<ENV
PUBLIC_ORIGIN=https://labs.test.invalid
ALLOWED_ORIGINS=https://labs.test.invalid
OIDC_ISSUER=https://idp.test.invalid
OIDC_CLIENT_ID=jtt-beta
OIDC_AUDIENCE=jtt-beta
RUNTIME_OWNER_ID=jtt-production
MAX_ACTIVE_SESSIONS=5
MAX_ACTIVE_SESSIONS_PER_STUDENT=1
BACKUP_STATUS_DIR=$root/backups/status
DOCKER_SOCKET_GID=$(stat -c '%g' "$root/docker.sock" 2>/dev/null || stat -f '%g' "$root/docker.sock")
JTT_COMMIT=0123456789ab
ENV
  } >"$root/repo/.env"
  chmod 600 "$root/repo/.env"
  printf '%s' "$(grep '^OBSERVABILITY_SCRAPE_TOKEN=' "$root/repo/.env" | cut -d= -f2-)" >"$root/repo/infrastructure/observability/secrets/scrape-token"
  chmod 644 "$root/repo/infrastructure/observability/secrets/scrape-token"
  chmod 711 "$root/repo/infrastructure/observability/secrets"
  printf '%s\n' "$root"
}

# --- running and asserting ----------------------------------------------------------------

failures=0
cases=0
out=
status=
root=

run() { # script case-root args...
  local script=$1
  root=$2
  shift 2
  : >"$root/log"
  # The case's FAKE_* settings, as whole NAME=value words (values may hold spaces).
  local fakes=() name
  for name in $(compgen -e | grep -E '^(FAKE_|CONFIRM_DESTROY$)' | grep -vE '^FAKE_(LOG|DOCKER_ROOT)$' || true); do
    fakes+=("$name=${!name}")
  done
  set +e
  out=$(env -i PATH="$fakebin:/usr/bin:/bin" HOME="$root" TMPDIR="$work" REAL_NODE="$real_node" \
    FAKE_LOG="$root/log" FAKE_DOCKER_ROOT="$root/docker-root" JTT_PROC_ROOT="$root/proc" \
    JTT_DOCKER_SOCKET="$root/docker.sock" JTT_BACKUP_CRON_FILE="$root/cron" \
    JTT_COMMAND_TIMEOUT="${JTT_COMMAND_TIMEOUT_FOR_TEST:-60}" \
    JTT_ALERTMANAGER_GID="${JTT_ALERTMANAGER_GID:-65534}" \
    ${fakes[@]+"${fakes[@]}"} \
    bash "$root/repo/scripts/$script" "$@" 2>&1)
  status=$?
  set -e
  printf '%s\n' "$out" >"$root/output"
}

check() { # description condition-command...
  local description=$1
  shift
  if "$@"; then return 0; fi
  failures=$((failures + 1))
  printf '  not ok: %s\n' "$description"
}

# Here-strings, not `printf | grep -q`: under pipefail an early grep exit can
# SIGPIPE the writer and report a miss for a line that is there (seen on Linux).
has_line() { grep -Eq "$1" <<<"$out"; }
has_fail() { has_line "^FAIL +$1( |$)"; }
lacks_line() { ! has_line "$1"; }
exit_is() { [ "$status" -eq "$1" ]; }

no_secret_leaked() {
  local value file
  [ -s "$root/secret-values" ] || return 1
  while IFS= read -r value; do
    if grep -qF "$value" <<<"$out"; then return 1; fi
    for file in "$root"/*.txt "$root"/evidence/*; do
      [ -f "$file" ] || continue
      if grep -qF "$value" "$file"; then return 1; fi
    done
    if grep -qF "$value" "$root/log"; then return 1; fi
  done <"$root/secret-values"
}

# Every docker and kubectl call is a read-only verb.
only_read_only_calls() {
  local violations
  violations=$(grep -E '^docker ' "$root/log" | sed -E 's/ -f [^ ]+//g; s/ --profile [^ ]+//g' |
    grep -vE '^docker (info|version|network inspect|image inspect|ps|inspect|port|stats|events --since [0-9]+ --until [0-9]+|compose (version|ps|exec -T (prometheus promtool query instant|prometheus wget -qO- http://127\.0\.0\.1:3000/api/health|alertmanager amtool alert query|postgres sh -c pg_isready|(api|terminal|sandboxd) node -e)))( |$)' |
    cat || true)
  violations+=$(grep -E '^kubectl ' "$root/log" | { grep -vE '^kubectl( -n kube-system)? (version|get)( |$)' || true; } || true)
  [ -z "$violations" ]
}

manual_never_passes() {
  local manual_count summary
  manual_count=$(printf '%s\n' "$out" | grep -c '^MANUAL CHECK REQUIRED ' || true)
  summary=$(printf '%s\n' "$out" | grep -E '^[0-9]+ PASS, ' | tail -1)
  [ -n "$summary" ] && grep -q " $manual_count MANUAL CHECK REQUIRED" <<<"$summary"
}

scenario() { # name, then the body runs in the caller
  cases=$((cases + 1))
  printf 'case %d: %s\n' "$cases" "$1"
}

common_properties() {
  check 'no secret value appears in output, report or call log' no_secret_leaked
  check 'only read-only docker/kubectl verbs were used' only_read_only_calls
  check 'MANUAL CHECK REQUIRED lines are counted separately' manual_never_passes
}

preflight() { run production-preflight.sh "$@" --backup-dir "$root/backups/postgres"; }

# --- production-preflight.sh ----------------------------------------------------------------

scenario 'preflight: a healthy host passes, with the manual checks still listed'
root=$(fixture ok)
preflight "$root" --report "$root/preflight.txt"
check 'exit 0' exit_is 0
check 'RESULT: PASS' has_line '^RESULT: PASS'
check 'secret reported by name only' has_line '^PASS +env\.present +OIDC_CLIENT_SECRET: present$'
check 'the admission decision is surfaced' has_line '^MANUAL CHECK REQUIRED +auth\.admission '
check 'the firewall cannot be proven from the host' has_line '^MANUAL CHECK REQUIRED +exposure\.firewall '
check 'off-host backup is a manual check' has_line '^MANUAL CHECK REQUIRED +backup\.offhost '
check 'no heartbeat destination is a manual check, not a pass' has_line '^MANUAL CHECK REQUIRED +observability\.heartbeat +no heartbeat destination'
check 'the attestation digest is compared' has_line '^PASS +k8s\.attestation-digest '
check 'the cluster API server is on loopback' has_line '^PASS +kind\.api-server-address .*127\.0\.0\.1:16443'
check 'the backup status directory is writable' has_line '^INFO +backup\.status-dir-writable '
check 'the configuration check receives the socket group' grep -q 'production-config-check.ts --env-file .* --docker-socket-gid ' "$root/log"
check 'the report is written' grep -q '^RESULT: PASS' "$root/preflight.txt"
common_properties

scenario 'preflight: usage errors exit 2'
root=$(fixture usage)
run production-preflight.sh "$root" --no-such-flag
check 'exit 2' exit_is 2

scenario 'preflight: a group-readable .env fails'
root=$(fixture envmode)
chmod 640 "$root/repo/.env"
preflight "$root"
check 'env.file-mode FAIL' has_fail 'env\.file-mode'
check 'exit 1' exit_is 1
common_properties

scenario 'preflight: a missing secret fails by name'
root=$(fixture missing)
grep -v '^OIDC_CLIENT_SECRET=' "$root/repo/.env" >"$root/env.tmp" && mv "$root/env.tmp" "$root/repo/.env" && chmod 600 "$root/repo/.env"
preflight "$root"
check 'OIDC_CLIENT_SECRET: MISSING' has_line '^FAIL +env\.present +OIDC_CLIENT_SECRET: MISSING$'
check 'exit 1' exit_is 1
common_properties

scenario 'preflight: the old 0600 scrape token fails (Prometheus runs as 65534)'
root=$(fixture token600)
chmod 600 "$root/repo/infrastructure/observability/secrets/scrape-token"
preflight "$root"
check 'scrape-token-mode FAIL' has_fail 'observability\.scrape-token-mode'
common_properties

scenario 'preflight: an untraversable token directory fails'
root=$(fixture tokendir)
chmod 700 "$root/repo/infrastructure/observability/secrets"
preflight "$root"
check 'scrape-token-mode FAIL' has_fail 'observability\.scrape-token-mode'

scenario 'preflight: a heartbeat destination Alertmanager cannot read fails'
root=$(fixture heartbeat)
printf 'https://heartbeat.test.invalid/ping/abc' >"$root/repo/infrastructure/observability/alertmanager/secrets/heartbeat-url"
chmod 600 "$root/repo/infrastructure/observability/alertmanager/secrets/heartbeat-url"
preflight "$root"
check 'heartbeat-mode FAIL' has_fail 'observability\.heartbeat-mode'
chmod 644 "$root/repo/infrastructure/observability/alertmanager/secrets/heartbeat-url"
preflight "$root"
check 'readable: PASS, and still a manual check that the service hears it' has_line '^PASS +observability\.heartbeat-mode '
check 'the manual heartbeat check remains' has_line '^MANUAL CHECK REQUIRED +observability\.heartbeat +a heartbeat destination is installed'
check 'the URL is never printed' lacks_line 'heartbeat\.test\.invalid'
common_properties

scenario 'preflight: pagerduty-routing-key readable via other (0644) still passes'
root=$(fixture pagerduty644)
printf 'pdkey_0123456789abcdef' >"$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
chmod 644 "$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
preflight "$root"
check 'readable via other: PASS' has_line '^PASS +observability\.pagerduty-routing-key-mode '
check 'the key is never printed' lacks_line 'pdkey_0123456789abcdef'
common_properties

scenario 'preflight: ALERTMANAGER_CONFIG_FILE left pointed at the validation config fails'
root=$(fixture alertmanagervalidationcfg)
echo 'ALERTMANAGER_CONFIG_FILE=infrastructure/observability/alertmanager/alertmanager.validation.yml' >>"$root/repo/.env"
preflight "$root"
check 'alertmanager-config FAIL' has_fail 'env\.alertmanager-config'
common_properties

scenario 'preflight: ALERTMANAGER_CONFIG_FILE unset, or pointed at the real file, passes'
root=$(fixture alertmanagerrealcfg)
preflight "$root"
check 'unset: alertmanager-config PASS' has_line '^PASS +env\.alertmanager-config '
echo 'ALERTMANAGER_CONFIG_FILE=infrastructure/observability/alertmanager/alertmanager.yml' >>"$root/repo/.env"
preflight "$root"
check 'explicit real path: alertmanager-config PASS' has_line '^PASS +env\.alertmanager-config '
common_properties

scenario 'preflight: pagerduty-routing-key readable via Alertmanager''s own group gid (0640) passes'
root=$(fixture pagerduty640match)
printf 'pdkey_0123456789abcdef' >"$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
chmod 640 "$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
# The fixture file's group is whatever this process's own primary group
# already is — no chgrp needed (that would require membership in an
# arbitrary target group). Telling the script that THIS is Alertmanager's
# gid proves the group-read branch of the check, without requiring root.
JTT_ALERTMANAGER_GID=$(id -g) preflight "$root"
check 'readable via matching group gid: PASS' has_line '^PASS +observability\.pagerduty-routing-key-mode '
check 'the key is never printed' lacks_line 'pdkey_0123456789abcdef'
common_properties

scenario 'preflight: pagerduty-routing-key with the wrong gid (0640, not Alertmanager''s) fails'
root=$(fixture pagerduty640wronggid)
printf 'pdkey_0123456789abcdef' >"$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
chmod 640 "$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
# Default JTT_ALERTMANAGER_GID (65534) almost certainly does not match this
# process's own primary group, which is the fixture file's actual gid.
preflight "$root"
check 'wrong gid: FAIL' has_fail 'observability\.pagerduty-routing-key-mode'
check 'the key is never printed' lacks_line 'pdkey_0123456789abcdef'
common_properties

scenario 'preflight: an unreadable pagerduty-routing-key (0600) fails regardless of gid'
root=$(fixture pagerduty600)
printf 'pdkey_0123456789abcdef' >"$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
chmod 600 "$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
# Even telling the script this process's own gid IS Alertmanager's does not
# help: the file's own mode has neither the group-read nor other-read bit set.
JTT_ALERTMANAGER_GID=$(id -g) preflight "$root"
check '0600, no readable bit for anyone but the owner: FAIL' has_fail 'observability\.pagerduty-routing-key-mode'
common_properties

scenario 'preflight: an untraversable secrets directory fails even with an otherwise-readable key'
root=$(fixture pagerduty640notraverse)
printf 'pdkey_0123456789abcdef' >"$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
chmod 640 "$root/repo/infrastructure/observability/alertmanager/secrets/pagerduty-routing-key"
chmod 700 "$root/repo/infrastructure/observability/alertmanager/secrets"
JTT_ALERTMANAGER_GID=$(id -g) preflight "$root"
check 'directory not traversable by other: FAIL' has_fail 'observability\.pagerduty-routing-key-mode'
chmod 711 "$root/repo/infrastructure/observability/alertmanager/secrets"
common_properties

scenario 'preflight: a stale scrape token fails, compared without printing either value'
root=$(fixture tokenstale)
printf 'stale-token-value-0123456789' >"$root/repo/infrastructure/observability/secrets/scrape-token"
preflight "$root"
check 'scrape-token-match FAIL' has_fail 'observability\.scrape-token-match'
check 'the stale value is not printed' bash -c '! grep -q stale-token-value <<<"$1"' _ "$out"
common_properties

scenario 'preflight: a non-Linux machine is not host evidence'
root=$(fixture darwin)
FAKE_UNAME_S=Darwin preflight "$root"
check 'host.os FAIL' has_fail 'host\.os'

scenario 'preflight: an unreachable daemon fails and the run still completes'
root=$(fixture dockerdown)
FAKE_DOCKER_DOWN=1 preflight "$root"
check 'docker.daemon FAIL' has_fail 'docker\.daemon'
check 'a RESULT line is still printed' has_line '^RESULT: FAIL'
check 'exit 1' exit_is 1

scenario 'preflight: a hung Docker daemon is a FAIL within the command timeout, not a hang'
root=$(fixture hung)
if type -P timeout >/dev/null 2>&1; then
  FAKE_DOCKER_HANG=1 JTT_COMMAND_TIMEOUT_FOR_TEST=2 preflight "$root"
  check 'docker.daemon FAIL' has_fail 'docker\.daemon'
  check 'the run still completes' has_line '^RESULT: FAIL'
else
  printf '  skipped: coreutils timeout is not installed here (it is on a Linux host and in CI)\n'
fi

scenario 'preflight: a missing Docker socket fails'
root=$(fixture nosocket)
rm -f "$root/docker.sock"
preflight "$root"
check 'docker.socket FAIL' has_fail 'docker\.socket'

scenario 'preflight: DOCKER_SOCKET_GID that is not the socket group fails'
root=$(fixture gid)
sed -i.bak 's/^DOCKER_SOCKET_GID=.*/DOCKER_SOCKET_GID=4242/' "$root/repo/.env" && rm -f "$root/repo/.env.bak"
preflight "$root"
check 'env.docker-socket-gid FAIL' has_fail 'env\.docker-socket-gid'

scenario 'preflight: critically low memory fails on the HostMemoryCritical threshold'
root=$(fixture memory)
printf 'MemTotal: 16000000 kB\nMemAvailable: 480000 kB\n' >"$root/proc/meminfo"
preflight "$root"
check 'host.memory-available FAIL' has_fail 'host\.memory-available'

scenario 'preflight: disk below HostDiskSpaceCritical fails'
root=$(fixture disk)
FAKE_DF_PCT=5 preflight "$root"
check 'disk.docker-root FAIL' has_fail 'disk\.docker-root'

scenario 'preflight: a failed or foreign or expired attestation fails'
root=$(fixture attfail)
FAKE_ATT_VERDICT=FAIL preflight "$root"
check 'verdict FAIL' has_fail 'k8s\.attestation'
root=$(fixture attuid)
FAKE_ATT_UID=uid-other preflight "$root"
check 'other cluster FAIL' has_fail 'k8s\.attestation'
root=$(fixture attold)
FAKE_ATT_AGE=700000 preflight "$root"
check 'expired FAIL' has_fail 'k8s\.attestation'
root=$(fixture attnone)
FAKE_NO_ATTESTATION=1 preflight "$root"
check 'missing FAIL' has_fail 'k8s\.attestation'

scenario 'preflight: an attestation measured against another contract fails'
root=$(fixture digest)
FAKE_ATT_DIGEST=digest-other preflight "$root"
check 'attestation-digest FAIL' has_fail 'k8s\.attestation-digest'

scenario 'preflight: seccompDefault off and a missing admission policy fail'
root=$(fixture cluster)
FAKE_SECCOMP=false FAKE_MISSING_POLICY=jumptotech-require-pod-security preflight "$root"
check 'seccomp FAIL' has_fail 'kind\.seccomp-default'
check 'admission FAIL' has_fail 'kind\.admission-policies'
common_properties

scenario 'preflight: a configuration the gates refuse fails the preflight'
root=$(fixture config)
FAKE_CONFIG_FAIL=1 preflight "$root"
check 'the FAIL line is shown' has_line '^    FAIL +capacity\.beta-contract'
check 'config.production FAIL' has_fail 'config\.production'
root=$(fixture configwarn)
FAKE_CONFIG_WARN=1 preflight "$root"
check 'configuration warnings are counted' has_line '^WARN +config\.production-warnings +1 WARN'
check 'a warning alone does not fail' exit_is 0
root=$(fixture configreport)
FAKE_CONFIG_FAIL=1 preflight "$root" --report "$root/preflight.txt"
check 'the report holds the FAIL lines its summary points at' grep -Eq '^    FAIL +capacity\.beta-contract' "$root/preflight.txt"

scenario 'preflight: a configuration check that dies without a result line still reports'
root=$(fixture configcrash)
FAKE_CONFIG_CRASH=1 preflight "$root" --report "$root/preflight.txt"
check 'config.production FAIL says it could not run' has_line '^FAIL +config\.production +the configuration check could not run'
check 'a RESULT line is still printed' has_line '^RESULT: FAIL'
check 'the report is written' grep -q '^RESULT: FAIL' "$root/preflight.txt"

scenario 'preflight: a checkout made under umask 077 fails'
root=$(fixture umask)
chmod 600 "$root/repo/labs/linux/lab.yaml"
chmod 700 "$root/repo/infrastructure/observability/grafana/provisioning"
preflight "$root"
check 'checkout.bind-mounts FAIL' has_fail 'checkout\.bind-mounts'

scenario 'preflight: a readable private key fails'
root=$(fixture key)
chmod 644 "$root/repo/infrastructure/docker/nginx/tls/privkey.pem"
preflight "$root"
check 'tls.key-mode FAIL' has_fail 'tls\.key-mode'

scenario 'preflight: a certificate the TLS check refuses fails'
root=$(fixture cert)
FAKE_TLS_STATUS=2 preflight "$root"
check 'tls.certificate FAIL' has_fail 'tls\.certificate'

scenario 'preflight: port 443 held outside Docker fails'
root=$(fixture port)
FAKE_SS_EXTRA='LISTEN 0 511 0.0.0.0:443 0.0.0.0:*' preflight "$root"
check 'exposure.port-443 FAIL' has_fail 'exposure\.port-443'
root=$(fixture listeners)
FAKE_SS_EXTRA='LISTEN 0 511 0.0.0.0:5432 0.0.0.0:*' preflight "$root"
check 'an extra public listener needs a person' has_line '^MANUAL CHECK REQUIRED +exposure\.other-listeners .*5432'
root=$(fixture resolved)
FAKE_SS_EXTRA='LISTEN 0 4096 127.0.0.53%lo:53 0.0.0.0:*' FAKE_SS_NO_SSH=1 preflight "$root"
check "systemd-resolved's loopback listener is not a public one" has_line '^PASS +exposure\.other-listeners'

scenario 'preflight: a backup schedule that is only a file, with its jobs commented out, is not a PASS'
root=$(fixture croncommented)
sed -i.bak 's/^/# /' "$root/cron" && rm -f "$root/cron.bak"
preflight "$root"
check 'backup.schedule needs a person' has_line '^MANUAL CHECK REQUIRED +backup\.schedule '
check 'the verification job is missing too' has_line '^MANUAL CHECK REQUIRED +backup\.verify-schedule '
check 'no backup.schedule PASS' lacks_line '^PASS +backup\.schedule '

scenario 'preflight: backup directories that overlap, or a missing status directory, fail'
root=$(fixture overlap)
mkdir -p "$root/backups/postgres/status"
sed -i.bak "s#^BACKUP_STATUS_DIR=.*#BACKUP_STATUS_DIR=$root/backups/postgres/status#" "$root/repo/.env" && rm -f "$root/repo/.env.bak"
preflight "$root"
check 'backup.overlap FAIL' has_fail 'backup\.overlap'
root=$(fixture nostatus)
rmdir "$root/backups/status"
preflight "$root"
check 'backup.status-dir FAIL' has_fail 'backup\.status-dir'

scenario 'preflight: a quiet host, a broken kind binary and an unreachable cluster API are reported, not fatal'
root=$(fixture quiet)
FAKE_SS_NO_SSH=1 FAKE_KIND_BROKEN=1 FAKE_KUBE_DOWN=1 preflight "$root"
check 'no other listener is a PASS' has_line '^PASS +exposure\.other-listeners '
check 'an unreachable cluster API fails' has_fail 'kind\.nodes'
check 'a kind that cannot report its version is warned about' has_line '^WARN +tools\.kind '
check 'the run still completes' has_line '^RESULT: FAIL'
common_properties

scenario 'preflight: missing sandbox images fail'
root=$(fixture images)
FAKE_MISSING_IMAGES=jumptotech/lab-linux:latest preflight "$root"
check 'images.LINUX_SANDBOX_IMAGE FAIL' has_fail 'images\.LINUX_SANDBOX_IMAGE'

scenario 'preflight: full Terraform release pins both images and offline profiles'
root=$(fixture tfimages)
preflight "$root"
check 'default TF-014 tag' has_line '^PASS +images.TERRAFORM_TF014_SANDBOX_IMAGE .*latest-tf014'
FAKE_MISSING_IMAGES=jumptotech/lab-terraform:latest preflight "$root"
check 'missing standard' has_fail 'images.TERRAFORM_SANDBOX_IMAGE'
FAKE_MISSING_IMAGES=jumptotech/lab-terraform:latest-tf014 preflight "$root"
check 'missing dedicated' has_fail 'images.TERRAFORM_TF014_SANDBOX_IMAGE'
FAKE_TF_PLATFORM=linux/arm64 preflight "$root"
check 'foreign architecture' has_fail 'images.TERRAFORM_TF014_SANDBOX_IMAGE'
FAKE_TF_ID=1 preflight "$root"
check 'alias or replaced tag' has_fail 'images.TERRAFORM_TF014_SANDBOX_IMAGE'
FAKE_TF_USER=root preflight "$root"
check 'root' has_fail 'images.TERRAFORM_TF014_SANDBOX_IMAGE'
FAKE_TF_PROFILE=wrong preflight "$root"
check 'incompatible provider' has_fail 'images.TERRAFORM_TF014_SANDBOX_IMAGE'
FAKE_TF_MODE=online preflight "$root"
check 'missing offline config' has_fail 'images.TERRAFORM_TF014_SANDBOX_IMAGE'
echo 'TERRAFORM_TF014_SANDBOX_IMAGE=custom:dedicated' >>"$root/repo/.env"
preflight "$root"
check 'explicit dedicated tag' has_line '^PASS +images.TERRAFORM_TF014_SANDBOX_IMAGE .*custom:dedicated'
printf 'TERRAFORM_TF014_SANDBOX_IMAGE_ID=sha256:%064d\n' 1 >>"$root/repo/.env"
preflight "$root"
check 'matching pinned IDs rejected' has_fail 'images.TF014_DISTINCT'
echo 'TERRAFORM_TF014_SANDBOX_IMAGE_ID=' >>"$root/repo/.env"
preflight "$root"
check 'missing approved ID' has_fail 'images.TERRAFORM_TF014_SANDBOX_IMAGE'
root=$(fixture signature)
echo 'raise SystemExit(1)' >"$root/repo/release-tf005/attest.py"
preflight "$root"
check 'signature refusal blocks release' has_fail 'images.TF_SIGNATURE'

common_properties

scenario 'preflight: a cluster-admin API server published beyond loopback fails, and one that cannot be read is not a PASS'
root=$(fixture kindapi)
FAKE_KIND_API_BINDINGS=$'6443/tcp -> 0.0.0.0:16443\n6443/tcp -> [::]:16443' preflight "$root"
check 'kind.api-server-address FAIL' has_fail 'kind\.api-server-address'
check 'the public binding is named' has_line 'kind\.api-server-address .*0\.0\.0\.0:16443'
check 'exit 1' exit_is 1
common_properties
root=$(fixture kindapiv6)
FAKE_KIND_API_BINDINGS=$'6443/tcp -> 127.0.0.1:16443\n6443/tcp -> [::]:16443' preflight "$root"
check 'an IPv6 wildcard beside loopback still fails' has_fail 'kind\.api-server-address'
root=$(fixture kindapiloop6)
FAKE_KIND_API_BINDINGS=$'6443/tcp -> 127.0.0.1:16443\n6443/tcp -> [::1]:16443' preflight "$root"
check 'IPv4 and IPv6 loopback pass' has_line '^PASS +kind\.api-server-address '
root=$(fixture kindapiunread)
FAKE_KIND_API_UNREADABLE=1 preflight "$root"
check 'an unreadable binding fails' has_fail 'kind\.api-server-address'

scenario 'preflight: a backup status directory this account cannot write is warned about'
root=$(fixture statusro)
chmod 555 "$root/backups/status"
preflight "$root"
check 'backup.status-dir still PASS (the api can read it)' has_line '^PASS +backup\.status-dir '
# root can write a 0555 directory, so only an unprivileged run can see the refusal.
if [ "$(id -u)" -ne 0 ]; then
  check 'backup.status-dir-writable WARN' has_line '^WARN +backup\.status-dir-writable .*BackupStale'
fi
chmod 755 "$root/backups/status"
common_properties

# --- refuse-on-production.sh (make clean, make sandbox-clean) ----------------------------------

guard() { run refuse-on-production.sh "$@" clean 'the PostgreSQL volume'; }

scenario 'guard: a development checkout may run make clean'
root=$(fixture guarddev)
rm -f "$root/repo/infrastructure/docker/nginx/tls/privkey.pem"
guard "$root"
check 'exit 0' exit_is 0
check 'nothing printed' lacks_line 'REFUSED'
common_properties_guard() {
  check 'no secret value appears in output or call log' no_secret_leaked
  check 'only read-only docker verbs were used' only_read_only_calls
}
common_properties_guard

scenario 'guard: an installed production TLS key refuses make clean until the project is named'
root=$(fixture guardkey)
guard "$root"
check 'exit 1' exit_is 1
check 'REFUSED, naming the reason' has_line 'production TLS key is installed'
check 'names what it would destroy and for which project' has_line "PostgreSQL volume for compose project 'jumptotech-labs'"
check 'says how to confirm' has_line 'CONFIRM_DESTROY=jumptotech-labs make clean'
CONFIRM_DESTROY=yes guard "$root"
check 'a confirmation that is not the project name is refused' exit_is 1
CONFIRM_DESTROY=jumptotech-labs guard "$root"
check 'the project name confirms' exit_is 0
common_properties_guard

scenario 'guard: a production restart policy on this project refuses, even after the key is gone'
root=$(fixture guardpolicy)
rm -f "$root/repo/infrastructure/docker/nginx/tls/privkey.pem"
FAKE_PROJECT_POLICY=$'on-failure\non-failure' guard "$root"
check 'exit 1' exit_is 1
check 'the restart policy is the reason' has_line 'production restart policy \(on-failure\)'
check 'the project filter is used' grep -q 'ps -aq --filter label=com.docker.compose.project=jumptotech-labs' "$root/log"
common_properties_guard

scenario 'guard: a legacy unless-stopped policy still refuses — a host not yet redeployed past the on-failure migration is still production'
root=$(fixture guardpolicylegacy)
rm -f "$root/repo/infrastructure/docker/nginx/tls/privkey.pem"
FAKE_PROJECT_POLICY=$'unless-stopped\nunless-stopped' guard "$root"
check 'exit 1' exit_is 1
check 'the restart policy is the reason' has_line 'production restart policy \(unless-stopped\)'
common_properties_guard

scenario 'guard: the confirmation must name the project .env selects'
root=$(fixture guardproject)
echo 'COMPOSE_PROJECT_NAME=jtt-hostval' >>"$root/repo/.env"
CONFIRM_DESTROY=jumptotech-labs guard "$root"
check 'the default project name does not confirm another project' exit_is 1
check 'the selected project is named' has_line "compose project 'jtt-hostval'"
CONFIRM_DESTROY=jtt-hostval guard "$root"
check 'its own name does' exit_is 0

scenario 'guard: make up / rebuild / db-up re-create the stack from the development files, and are refused on production'
root=$(fixture guardrecreates)
run refuse-on-production.sh "$root" --recreates rebuild
check 'exit 1' exit_is 1
check 'names the target' has_line '^REFUSED: make rebuild on a production checkout'
check 'says what it would do' has_line 'development files only'
check 'points at the production command' has_line 'prod up -d'
check 'does not claim to destroy anything' lacks_line 'would destroy'
common_properties_guard
rm -f "$root/repo/infrastructure/docker/nginx/tls/privkey.pem"
run refuse-on-production.sh "$root" --recreates rebuild
check 'a development checkout may rebuild' exit_is 0
FAKE_PROJECT_POLICY=on-failure run refuse-on-production.sh "$root" --recreates up
check 'a running production stack refuses make up even without the key' exit_is 1
FAKE_PROJECT_POLICY=unless-stopped run refuse-on-production.sh "$root" --recreates up
check 'a running production stack under the legacy policy also refuses make up' exit_is 1
run refuse-on-production.sh "$root" --recreates
check '--recreates without a target is a usage error' exit_is 2

scenario 'guard: usage errors exit 2'
root=$(fixture guardusage)
run refuse-on-production.sh "$root" clean
check 'exit 2' exit_is 2

# --- private-beta-smoke.sh ---------------------------------------------------------------------

smoke() { run private-beta-smoke.sh "$@"; }

scenario 'smoke: a healthy deployment passes and writes evidence, leaving the person-only checks'
root=$(fixture smoke)
smoke "$root" --public-ip 203.0.113.10 --report-dir "$root/evidence"
check 'exit 0' exit_is 0
check 'RESULT: PASS' has_line '^RESULT: PASS'
check 'development auth is refused' has_line '^PASS +auth\.dev-identity-refused-authorization '
check 'the development student header is refused' has_line '^PASS +auth\.dev-identity-refused-x-dev-student-id '
check 'the api requires a session' has_line '^PASS +auth\.required/api/sessions '
check 'a student flow is a manual check' has_line '^MANUAL CHECK REQUIRED +student\.flow '
check 'alert delivery is a manual check' has_line '^MANUAL CHECK REQUIRED +alerts\.delivery '
check 'the external heartbeat is a manual check' has_line '^MANUAL CHECK REQUIRED +alerts\.heartbeat '
check 'the always-firing Watchdog proves rules are evaluated' has_line '^PASS +observability\.watchdog '
check 'the Watchdog is not reported as an incident' has_line '^PASS +observability\.alerts +no alert is firing'
check 'the external scan is a manual check' has_line '^MANUAL CHECK REQUIRED +exposure\.external '
check 'loopback-only neighbours and the edge pass the host-wide check' has_line '^PASS +exposure\.host-containers '
check 'an evidence file is written' bash -c 'ls "$1"/evidence/private-beta-smoke-*.txt >/dev/null' _ "$root"
check 'the evidence says which host it proves' bash -c 'grep -q "proves nothing about any other host" "$1"/evidence/private-beta-smoke-*.txt' _ "$root"
common_properties

scenario 'smoke: a service running another commit than the checkout fails; an unattested commit warns'
root=$(fixture releasestale)
FAKE_STALE_SERVICE=terminal smoke "$root"
check 'release.commit FAIL' has_fail 'release\.commit'
check 'names the stale service' has_line 'release\.commit .*terminal=fedcba987654'
root=$(fixture releaseunknown)
FAKE_BUILD_COMMIT=unknown smoke "$root"
check 'an unset JTT_COMMIT warns' has_line '^WARN +release\.commit '
check 'and does not fail by itself' lacks_line '^FAIL +release\.commit'
root=$(fixture releasehealthy)
smoke "$root"
check 'the checkout commit passes' has_line '^PASS +release\.commit '

scenario 'smoke: a plaintext origin is refused before anything runs'
root=$(fixture smokeusage)
smoke "$root" --origin http://labs.test.invalid
check 'exit 2' exit_is 2
check 'nothing was called' bash -c '! grep -q . "$1/log"' _ "$root"

scenario 'smoke: a stack that is not running fails everywhere and still finishes'
root=$(fixture down)
FAKE_COMPOSE_DOWN=1 smoke "$root" --report-dir "$root/evidence"
check 'stack FAIL' has_fail 'stack\.api'
check 'readiness FAIL' has_fail 'ready\.api'
check 'targets FAIL' has_fail 'observability\.targets'
check 'backup FAIL' has_fail 'backup\.recent'
check 'RESULT: FAIL' has_line '^RESULT: FAIL'
check 'evidence is still written' bash -c 'ls "$1"/evidence/private-beta-smoke-*.txt >/dev/null' _ "$root"
common_properties

scenario 'smoke: an unhealthy or missing service fails'
root=$(fixture unhealthy)
FAKE_UNHEALTHY=web FAKE_MISSING_SERVICE=grafana smoke "$root"
check 'stack.web FAIL' has_fail 'stack\.web'
check 'stack.grafana FAIL' has_fail 'stack\.grafana'
check 'exit 1' exit_is 1

scenario 'smoke: a service that is not ready fails'
root=$(fixture ready)
FAKE_NOT_READY=sandboxd smoke "$root"
check 'ready.sandboxd FAIL' has_fail 'ready\.sandboxd'

scenario 'smoke: an unavailable provider fails, AWS is informational'
root=$(fixture provider)
FAKE_DOCKER_PROVIDER=false smoke "$root"
check 'runtime.provider-docker FAIL' has_fail 'runtime\.provider-docker'
check 'aws is INFO' has_line '^INFO +runtime\.provider-aws '

scenario 'smoke: development authentication answering in production fails'
root=$(fixture devauth)
FAKE_DEV_AUTH_OPEN=1 smoke "$root"
check 'auth.dev-identity-refused-authorization FAIL' has_fail 'auth\.dev-identity-refused-authorization'

scenario 'smoke: a broken TLS chain, a missing redirect and missing HSTS fail'
root=$(fixture edge)
FAKE_TLS_BROKEN=1 smoke "$root"
check 'edge.https FAIL' has_fail 'edge\.https'
check 'an unreachable edge is not reported as /internal not routed' has_fail 'edge\.internal-not-routed'
check 'an unreachable edge is not reported as /metrics not routed' has_fail 'edge\.not-routed/metrics'

scenario 'smoke: a Prometheus that does not answer is not "no alert is firing"'
root=$(fixture promdown)
FAKE_PROM_DOWN=1 smoke "$root"
check 'observability.targets FAIL' has_fail 'observability\.targets'
check 'observability.alerts FAIL' has_fail 'observability\.alerts'
check 'observability.watchdog FAIL' has_fail 'observability\.watchdog'
root=$(fixture nowatchdog)
FAKE_NO_WATCHDOG=1 smoke "$root"
check 'no Watchdog firing: rules are not being evaluated, a FAIL' has_line '^FAIL +observability\.watchdog +Watchdog is not firing'
FAKE_FIRING=HostDiskSpaceLow smoke "$root"
check 'a real alert beside the Watchdog is named without it' has_line '^WARN +observability\.alerts +firing: HostDiskSpaceLow \('
root=$(fixture redirect)
FAKE_REDIRECT_CODE=200 FAKE_NO_HSTS=1 smoke "$root"
check 'edge.http-redirect FAIL' has_fail 'edge\.http-redirect'
check 'edge.hsts FAIL' has_fail 'edge\.hsts'

scenario 'smoke: sign-in that cannot reach the identity provider fails'
root=$(fixture login)
FAKE_LOGIN_LOCATION=https://labs.test.invalid/error smoke "$root"
check 'auth.login-redirect FAIL' has_fail 'auth\.login-redirect'

scenario 'smoke: internal and metrics paths reachable through the edge fail'
root=$(fixture internal)
FAKE_INTERNAL_OPEN=1 FAKE_METRICS_OPEN=1 smoke "$root"
check 'edge.internal-not-routed FAIL' has_fail 'edge\.internal-not-routed'
check 'edge.not-routed/metrics FAIL' has_fail 'edge\.not-routed/metrics'

scenario 'smoke: an unexpected publication, a routable database network and open public ports fail'
root=$(fixture exposure)
FAKE_POSTGRES_PUBLISHED=1 FAKE_DB_INTERNAL=false FAKE_OPEN_PORTS='5432 9090' smoke "$root" --public-ip 203.0.113.10
check 'exposure.published FAIL' has_fail 'exposure\.published'
check 'exposure.database-network FAIL' has_fail 'exposure\.database-network'
check 'exposure.public-ip FAIL' has_fail 'exposure\.public-ip'

scenario 'smoke: a container outside the stack published beyond loopback fails'
root=$(fixture hostports)
FAKE_HOST_PORTS=$'jtt-hostval-web-1|127.0.0.1:3000->3000/tcp\njtt-hostval-api-1|0.0.0.0:4000->4000/tcp, 127.0.0.1:9400->9400/tcp\njumptotech-labs-control-plane|0.0.0.0:16443->6443/tcp' smoke "$root"
check 'exposure.host-containers FAIL' has_fail 'exposure\.host-containers'
check 'names the public validation api' has_line 'exposure\.host-containers .*jtt-hostval-api-1 0\.0\.0\.0:4000->4000/tcp'
check 'names a public cluster API' has_line 'exposure\.host-containers .*jumptotech-labs-control-plane 0\.0\.0\.0:16443->6443/tcp'
check 'does not name a loopback binding' lacks_line 'exposure\.host-containers .*127\.0\.0\.1:9400'
common_properties
root=$(fixture hostportsweb)
FAKE_HOST_PORTS='some-proxy-1|0.0.0.0:443->8443/tcp' smoke "$root"
check "443 published by a container that is not this stack's web fails" has_line 'exposure\.host-containers .*some-proxy-1 0\.0\.0\.0:443->8443/tcp'
root=$(fixture hostportsbroken)
FAKE_PS_PORTS_BROKEN=1 smoke "$root"
check 'a daemon that cannot list containers is a FAIL, not a pass' has_fail 'exposure\.host-containers'

scenario 'smoke: a scrape target down, the wrong capacity and no attestation fail'
root=$(fixture observability)
FAKE_TARGET_DOWN=terminal FAKE_CAPACITY=20 FAKE_ATTESTED=0 FAKE_FIRING=ServiceDown smoke "$root"
check 'observability.targets FAIL' has_fail 'observability\.targets'
check 'capacity.deployed FAIL' has_fail 'capacity\.deployed'
check 'runtime.capacity FAIL' has_fail 'runtime\.capacity'
check 'k8s.attestation FAIL' has_fail 'k8s\.attestation'
check 'a firing alert is named' has_line '^WARN +observability\.alerts +firing: ServiceDown'

scenario 'smoke: no backup, a stale backup, no off-host copy and an expiring certificate fail'
root=$(fixture backups)
FAKE_NO_BACKUP=1 FAKE_OFFHOST=0 FAKE_CERT_DAYS=3.2 smoke "$root"
check 'backup.recent FAIL' has_fail 'backup\.recent'
check 'backup.offhost FAIL' has_fail 'backup\.offhost'
check 'tls.expiry-metric FAIL' has_fail 'tls\.expiry-metric'
root=$(fixture stale)
FAKE_BACKUP_AGE=200000 smoke "$root"
check 'stale backup FAIL' has_fail 'backup\.recent'

scenario 'smoke: Docker restarts are warned about; a service without the production restart policy fails'
root=$(fixture restarts)
FAKE_RESTARTS=3 FAKE_RESTART_POLICY=no smoke "$root"
check 'restarts WARN' has_line '^WARN +stack\.api-restarts '
check 'restart policy FAIL' has_fail 'stack\.api-restart-policy'
root=$(fixture always)
FAKE_RESTART_POLICY=always smoke "$root"
check 'restart: always FAIL' has_fail 'stack\.web-restart-policy'
root=$(fixture retrycap)
FAKE_RESTART_MAX_RETRY=0 smoke "$root"
check 'restart: on-failure with no cap (unbounded retries) FAIL' has_fail 'stack\.api-restart-policy'

scenario 'smoke: a restart policy that could not be read is a FAIL, not a silent skip'
root=$(fixture inspectbroken)
FAKE_INSPECT_BROKEN=1 smoke "$root"
check 'restart policy FAIL' has_fail 'stack\.api-restart-policy'

scenario 'preflight: a check whose own command failed is a FAIL, never a PASS'
root=$(fixture commandsfail)
FAKE_SECOPTS_BROKEN=1 FAKE_SS_BROKEN=1 FAKE_GIT_STATUS_BROKEN=1 preflight "$root"
check 'docker.rootless FAIL' has_fail 'docker\.rootless'
check 'exposure.listeners FAIL' has_fail 'exposure\.listeners'
check 'no port is declared free' lacks_line '^PASS +exposure\.'
check 'git.clean FAIL' has_fail 'git\.clean'
check 'RESULT is not PASS' lacks_line '^RESULT: PASS'

# --- make observability-token ------------------------------------------------------------------

scenario 'make observability-token: reads .env as Compose does, and refuses to write nothing'
root=$work/token
mkdir -p "$root/scripts"
cp "$source_repo/scripts/production-host-lib.sh" "$root/scripts/"
token_file=$root/infrastructure/observability/secrets/scrape-token
token() { (cd "$root" && make -s -f "$source_repo/Makefile" observability-token >/dev/null 2>&1); }
token_refused() { ! token; }
check 'no .env: refused' token_refused
check 'no .env: nothing written' test ! -s "$token_file"
printf 'OBSERVABILITY_SCRAPE_TOKEN=\n' >"$root/.env"
check 'an empty value: refused' token_refused
printf 'OBSERVABILITY_SCRAPE_TOKEN=first\nOBSERVABILITY_SCRAPE_TOKEN="second"\n' >"$root/.env"
check 'the last assignment, unquoted' bash -c 'cd "$1" && make -s -f "$2/Makefile" observability-token >/dev/null && [ "$(cat "$3")" = second ]' _ "$root" "$source_repo" "$token_file"

# --- host-capacity-sample.sh --------------------------------------------------------------------

scenario 'sampler: records host and container samples and prints the peaks'
root=$(fixture sampler)
run host-capacity-sample.sh "$root" --out-dir "$root/capacity" --interval 1 --duration 0 --kubeconfig "$root/kubeconfig"
check 'exit 0' exit_is 0
check 'host.csv has a header and a sample' bash -c '[ "$(wc -l <"$1/capacity/host.csv")" -eq 2 ]' _ "$root"
check 'memory, containers and pods are recorded' bash -c 'tail -1 "$1/capacity/host.csv" | grep -Eq ",15625,11718,.*,1,1,3,"' _ "$root"
check 'the first sample has no CPU interval yet; pressure and both OOM counts are recorded' bash -c 'tail -1 "$1/capacity/host.csv" | grep -Eq ",3,,,,1.25,3.50,0.75,2,0.10,[0-9]*,0$"' _ "$root"
check 'the header names the saturation columns' bash -c 'head -1 "$1/capacity/host.csv" | grep -q ",cpu_steal_pct,psi_cpu_some_avg60,psi_memory_some_avg60,psi_io_some_avg60,oom_kills_total,psi_memory_full_avg60,docker_root_inodes_free,docker_oom_events$"' _ "$root"
check 'the peaks include memory pressure and OOM kills' has_line '^peak memory pressure +some 3.5 / full 0.1 '
check 'the kernel OOM kills in the run are printed' has_line '^OOM kills in the run +0 '
check 'container memory is converted to MiB' grep -q ',jumptotech-labs-postgres-1,0.20,1126,12$' "$root/capacity/containers.csv"
check 'the peaks are printed' has_line '^peak containers +1 running'
check 'only read-only calls' only_read_only_calls
printf 'time,load1\n2026-01-01T00:00:00Z,1\n' >"$root/old.csv"
mkdir -p "$root/oldrun" && cp "$root/old.csv" "$root/oldrun/host.csv"
run host-capacity-sample.sh "$root" --out-dir "$root/oldrun" --interval 1 --duration 0
check 'appending to a host.csv with other columns is refused' exit_is 2
run host-capacity-sample.sh "$root" --out-dir "$root/capacity" --interval 1 --duration 0
check 'a rerun by this version appends to its own host.csv' bash -c '[ "$(wc -l <"$1/capacity/host.csv")" -eq 3 ]' _ "$root"

scenario 'sampler: a container the kernel OOM-killed is recorded, not only its peak memory'
root=$(fixture sampleroom)
FAKE_OOM='jtt-lab-aaaa jtt-lab-bbbb' run host-capacity-sample.sh "$root" --out-dir "$root/capacity" --interval 1 --duration 0
check 'exit 0' exit_is 0
check 'the Docker OOM event count is in host.csv, beside the kernel count' bash -c 'tail -1 "$1/capacity/host.csv" | grep -Eq ",2,0.10,[0-9]*,2$"' _ "$root"
check 'each victim is in oom.csv' bash -c 'grep -q ",jtt-lab-aaaa$" "$1/capacity/oom.csv" && grep -q ",jtt-lab-bbbb$" "$1/capacity/oom.csv"' _ "$root"
check 'the kill count is printed' has_line '^container OOM events +2 '
check 'only read-only calls' only_read_only_calls

scenario 'sampler: usage errors exit 2'
root=$(fixture samplerusage)
run host-capacity-sample.sh "$root" --interval 0
check 'exit 2' exit_is 2

printf '\n%d case(s), %d failed assertion(s)\n' "$cases" "$failures"
[ "$failures" -eq 0 ]
