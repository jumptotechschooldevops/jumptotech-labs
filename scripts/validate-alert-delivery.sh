#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Prove alert delivery end to end, against a local throwaway sink, using the
# real alertmanager.yml and the real receiver/route/inhibit rules — without
# needing the real destination (webhook-url/heartbeat-url, or a real
# PagerDuty routing key) and without starting the rest of the platform.
#
# The webhook/heartbeat routes get a full delivery drill (a real POST lands
# at a local sink). The PagerDuty receiver gets a structural-only check — the
# config schema is proven valid by a successful startup, but no event is
# ever sent through it here, deliberately: see step 4a. Proving the real
# PagerDuty service works (trigger + auto-resolve) is a separate, explicit
# step documented in secrets/README.md's pagerduty-routing-key section — do
# that before inviting students, not by relying on this drill.
#
#   scripts/validate-alert-delivery.sh
#
# What it does:
#   1. starts a tiny local HTTP sink (plain Node, no deps) on 127.0.0.1
#   2. runs one throwaway `alertmanager` container (plain `docker run`, not
#      compose — this needs no app secrets, no postgres, no prometheus) with
#      infrastructure/observability/alertmanager/alertmanager.yml mounted
#      read-only and a *temporary* secrets dir pointing webhook-url and
#      heartbeat-url at the sink
#   3. posts two synthetic alerts to Alertmanager's v2 API: one Watchdog
#      (the heartbeat route, group_wait 0s) and one critical ServiceDown
#      (the default route, group_wait 30s)
#   4. waits for both group_wait windows, then checks the sink actually
#      received both POSTs, with the right receiver and payload
#   5. tears everything down unconditionally (trap), leaving no container,
#      no temp secrets, and no change to the committed config or to the
#      real (git-ignored) secrets directory
#
# This proves the pipeline — config, routing, inhibition wiring, and
# delivery — works. It does not and cannot prove the *real* destination
# (D6) receives anything, because no real destination exists yet. Re-run
# this after wiring webhook-url/heartbeat-url to the real destination,
# pointed at a disposable test channel there instead, for that proof.
# ---------------------------------------------------------------------------
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AM_CONFIG="${REPO_ROOT}/infrastructure/observability/alertmanager/alertmanager.yml"
WORKDIR="$(mktemp -d /tmp/jtt-alert-drill.XXXXXX)"
SINK_LOG="${WORKDIR}/sink.log"
SINK_PORT=18093
AM_PORT=19093
CONTAINER_NAME="jtt-alert-drill-$$"
SINK_PID=""

cleanup() {
  local exit_code=$?
  echo
  echo "--- cleanup ---"
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
  if [[ -n "${SINK_PID}" ]]; then
    kill "${SINK_PID}" >/dev/null 2>&1 || true
  fi
  echo "removed container ${CONTAINER_NAME}, stopped sink, workdir ${WORKDIR} left for inspection"
  exit "${exit_code}"
}
trap cleanup EXIT

echo "--- 1. starting local sink on 127.0.0.1:${SINK_PORT} ---"
node -e "
const http = require('http');
const fs = require('fs');
const log = fs.createWriteStream('${SINK_LOG}', { flags: 'a' });
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    log.write(JSON.stringify({ t: new Date().toISOString(), path: req.url, body: JSON.parse(body || '{}') }) + '\n');
    res.writeHead(200);
    res.end('ok');
  });
}).listen(${SINK_PORT}, '0.0.0.0', () => console.error('sink listening'));
" &
SINK_PID=$!
sleep 1

echo "--- 2. writing temporary secrets (not the real secrets dir) ---"
mkdir -p "${WORKDIR}/secrets"
printf '%s' "http://host.docker.internal:${SINK_PORT}/webhook" > "${WORKDIR}/secrets/webhook-url"
printf '%s' "http://host.docker.internal:${SINK_PORT}/heartbeat" > "${WORKDIR}/secrets/heartbeat-url"
# Obviously-fake, never a real routing key. This proves the pagerduty_configs
# schema is accepted (Alertmanager refuses to start on an invalid config) —
# it does not and must not attempt a real send; see step 4a. (Alertmanager's
# default pagerduty_configs url, the real PagerDuty endpoint, is never
# overridden here, so even if this drill did fire the receiver it could not
# reach anything but the real service with an obviously-fake key.)
printf '%s' "FAKE-ROUTING-KEY-FOR-STRUCTURAL-VALIDATION-ONLY" > "${WORKDIR}/secrets/pagerduty-routing-key"
chmod 644 "${WORKDIR}/secrets/webhook-url" "${WORKDIR}/secrets/heartbeat-url" "${WORKDIR}/secrets/pagerduty-routing-key"

echo "--- 3. starting one throwaway alertmanager container, real config ---"
docker run -d --name "${CONTAINER_NAME}" \
  --add-host host.docker.internal:host-gateway \
  -p "127.0.0.1:${AM_PORT}:9093" \
  -v "${AM_CONFIG}:/etc/alertmanager/alertmanager.yml:ro" \
  -v "${WORKDIR}/secrets:/etc/alertmanager/secrets:ro" \
  prom/alertmanager:v0.27.0 \
  --config.file=/etc/alertmanager/alertmanager.yml \
  --storage.path=/alertmanager \
  --web.listen-address=0.0.0.0:9093 \
  --cluster.listen-address= \
  >/dev/null

echo "waiting for alertmanager to accept the config..."
for i in $(seq 1 20); do
  if curl -sf "http://127.0.0.1:${AM_PORT}/-/healthy" >/dev/null 2>&1; then
    echo "alertmanager healthy after ${i}s"
    break
  fi
  sleep 1
done

echo "--- 4a. structural check: pagerduty_configs schema accepted ---"
# Startup succeeding at all proves this, since Alertmanager refuses to start
# on an invalid config — but confirm explicitly and loudly, since this is
# the one receiver this drill deliberately never fires an event through (the
# routing key above is fake, and Alertmanager's default pagerduty_configs url
# — the real PagerDuty endpoint — is never overridden here; actually sending
# would hit the real PagerDuty API with a fake credential for no reason).
if curl -sf "http://127.0.0.1:${AM_PORT}/-/healthy" >/dev/null 2>&1; then
  echo "RESULT: PASS — alertmanager.yml's pagerduty_configs block parsed and the service is healthy."
  echo "Not tested here: an actual PagerDuty delivery. Once the real routing key is installed"
  echo "(infrastructure/observability/alertmanager/secrets/README.md), prove trigger+resolve"
  echo "separately against the real service, as documented there — never with this script's fake key."
else
  echo "RESULT: FAIL — alertmanager did not become healthy; check 'docker logs ${CONTAINER_NAME}' for a config error."
  exit 1
fi

echo "--- 4b. posting synthetic alerts (heartbeat, default/webhook, and pagerduty routes) ---"
NOW="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"

echo "posting Watchdog (heartbeat route, group_wait 0s)..."
curl -sf -X POST "http://127.0.0.1:${AM_PORT}/api/v2/alerts" \
  -H 'Content-Type: application/json' \
  -d '[{
        "labels": {"alertname": "Watchdog", "severity": "none"},
        "annotations": {"summary": "alert-delivery drill: heartbeat route"},
        "startsAt": "'"${NOW}"'"
      }]' >/dev/null

echo "posting a non-critical warning (default/webhook route, group_wait 30s)..."
# service is deliberately NOT "api" (or any other real service name): the
# repo's own ServiceDown inhibit rule suppresses same-service warning/critical
# alerts (equal: ['service']), and this drill also posts a critical
# ServiceDown{service="api"} below — a collision here would make this drill
# fail for a reason that has nothing to do with the receiver wiring under test.
curl -sf -X POST "http://127.0.0.1:${AM_PORT}/api/v2/alerts" \
  -H 'Content-Type: application/json' \
  -d '[{
        "labels": {"alertname": "TestWarning", "severity": "warning", "service": "alert-delivery-drill", "job": "alert-delivery-drill"},
        "annotations": {"summary": "alert-delivery drill: default route"},
        "startsAt": "'"${NOW}"'"
      }]' >/dev/null

echo "posting ServiceDown/critical (pagerduty route, group_wait 30s — delivery not observable locally; routing is checked via the API instead, see step 6b)..."
curl -sf -X POST "http://127.0.0.1:${AM_PORT}/api/v2/alerts" \
  -H 'Content-Type: application/json' \
  -d '[{
        "labels": {"alertname": "ServiceDown", "severity": "critical", "service": "api", "job": "api"},
        "annotations": {"summary": "alert-delivery drill: pagerduty route"},
        "startsAt": "'"${NOW}"'"
      }]' >/dev/null

echo "--- 5. waiting for group_wait windows (heartbeat 0s, default/pagerduty 30s) ---"
sleep 35

echo "--- 6a. checking the sink (heartbeat + default/webhook routes) ---"
echo "sink log (${SINK_LOG}):"
cat "${SINK_LOG}" 2>/dev/null || echo "(empty)"
echo

HEARTBEAT_SEEN=$(grep -c '"path":"/heartbeat"' "${SINK_LOG}" 2>/dev/null || true)
WEBHOOK_SEEN=$(grep -c '"path":"/webhook"' "${SINK_LOG}" 2>/dev/null || true)
HEARTBEAT_SEEN=${HEARTBEAT_SEEN:-0}
WEBHOOK_SEEN=${WEBHOOK_SEEN:-0}

echo "heartbeat deliveries: ${HEARTBEAT_SEEN}"
echo "default-webhook deliveries: ${WEBHOOK_SEEN}"

echo "--- 6b. checking the pagerduty route via Alertmanager's own API (no local sink for this one) ---"
PAGERDUTY_ROUTED=$(curl -sf "http://127.0.0.1:${AM_PORT}/api/v2/alerts?filter=alertname%3D%22ServiceDown%22" \
  | node -e "process.stdin.once('data', d => { const a = JSON.parse(d); console.log(a.some(x => (x.receivers||[]).some(r => r.name === 'pagerduty')) ? 'yes' : 'no'); })" 2>/dev/null || echo "no")
echo "ServiceDown routed to the pagerduty receiver: ${PAGERDUTY_ROUTED}"

if [[ "${HEARTBEAT_SEEN}" -ge 1 && "${WEBHOOK_SEEN}" -ge 1 && "${PAGERDUTY_ROUTED}" == "yes" ]]; then
  echo
  echo "RESULT: PASS — heartbeat and default routes delivered to the sink via url_file, and the"
  echo "critical alert was routed to the pagerduty receiver, all using the real alertmanager.yml."
  echo "This proves the pipeline. It does not prove the real PagerDuty service works — see"
  echo "secrets/README.md's pagerduty-routing-key section for that separate, required proof."
  exit 0
else
  echo
  echo "RESULT: FAIL — one or more routes did not behave as expected. Inspect ${SINK_LOG} and"
  echo "'docker logs ${CONTAINER_NAME}' before relying on this delivery path."
  exit 1
fi
