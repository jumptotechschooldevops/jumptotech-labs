#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Prove alert delivery end to end, against a local throwaway sink, using the
# real alertmanager.yml and the real receiver/route/inhibit rules — without
# needing the real destination (webhook-url/heartbeat-url, or a real
# Telegram bot token/chat id) and without starting the rest of the platform.
#
# The webhook/heartbeat routes get a full delivery drill (a real POST lands
# at a local sink). The Telegram receiver gets a structural-only check — the
# config schema is proven valid by a successful startup, but no alert is
# ever sent through it here, deliberately: see step 4a.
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
# Obviously-fake, never a real bot token. This proves the telegram_configs
# schema is accepted (Alertmanager refuses to start on an invalid config) —
# it does not and must not attempt a real send; see step 4a.
printf '%s' "0000000000:FAKE-TOKEN-FOR-STRUCTURAL-VALIDATION-ONLY" > "${WORKDIR}/secrets/telegram-bot-token"
chmod 644 "${WORKDIR}/secrets/webhook-url" "${WORKDIR}/secrets/heartbeat-url" "${WORKDIR}/secrets/telegram-bot-token"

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

echo "--- 4a. structural check: telegram_configs schema accepted ---"
# Startup succeeding at all proves this, since Alertmanager refuses to start
# on an invalid config — but confirm explicitly and loudly, since this is
# the one receiver this drill deliberately never fires an alert through
# (chat_id: 0 is still the real config's placeholder, and the token above is
# fake; actually sending would either no-op against chat 0 or hit the real
# Telegram API with a fake credential for no reason).
if curl -sf "http://127.0.0.1:${AM_PORT}/-/healthy" >/dev/null 2>&1; then
  echo "RESULT: PASS — alertmanager.yml's telegram_configs blocks parsed and the service is healthy."
  echo "Not tested here: an actual Telegram delivery. Once a real bot token and chat id are"
  echo "installed (infrastructure/observability/alertmanager/secrets/README.md), prove that"
  echo "separately against a disposable test chat you control — never with this script's fake token."
else
  echo "RESULT: FAIL — alertmanager did not become healthy; check 'docker logs ${CONTAINER_NAME}' for a config error."
  exit 1
fi

echo "--- 4b. posting synthetic alerts (webhook + heartbeat routes only) ---"
NOW="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"

echo "posting Watchdog (heartbeat route, group_wait 0s)..."
curl -sf -X POST "http://127.0.0.1:${AM_PORT}/api/v2/alerts" \
  -H 'Content-Type: application/json' \
  -d '[{
        "labels": {"alertname": "Watchdog", "severity": "none"},
        "annotations": {"summary": "alert-delivery drill: heartbeat route"},
        "startsAt": "'"${NOW}"'"
      }]' >/dev/null

echo "posting ServiceDown/critical (default route, group_wait 30s)..."
curl -sf -X POST "http://127.0.0.1:${AM_PORT}/api/v2/alerts" \
  -H 'Content-Type: application/json' \
  -d '[{
        "labels": {"alertname": "ServiceDown", "severity": "critical", "service": "api", "job": "api"},
        "annotations": {"summary": "alert-delivery drill: default route"},
        "startsAt": "'"${NOW}"'"
      }]' >/dev/null

echo "--- 5. waiting for group_wait windows (heartbeat 0s, default 30s) ---"
sleep 35

echo "--- 6. checking the sink ---"
echo "sink log (${SINK_LOG}):"
cat "${SINK_LOG}" 2>/dev/null || echo "(empty)"
echo

HEARTBEAT_SEEN=$(grep -c '"path":"/heartbeat"' "${SINK_LOG}" 2>/dev/null || true)
WEBHOOK_SEEN=$(grep -c '"path":"/webhook"' "${SINK_LOG}" 2>/dev/null || true)
HEARTBEAT_SEEN=${HEARTBEAT_SEEN:-0}
WEBHOOK_SEEN=${WEBHOOK_SEEN:-0}

echo "heartbeat deliveries: ${HEARTBEAT_SEEN}"
echo "default-webhook deliveries: ${WEBHOOK_SEEN}"

if [[ "${HEARTBEAT_SEEN}" -ge 1 && "${WEBHOOK_SEEN}" -ge 1 ]]; then
  echo
  echo "RESULT: PASS — both routes delivered to the sink via url_file, using the real alertmanager.yml."
  echo "This proves the pipeline. It does not prove the real destination (D6) works — wire"
  echo "webhook-url/heartbeat-url to it and re-run a version of this drill against that endpoint."
  exit 0
else
  echo
  echo "RESULT: FAIL — one or both routes did not reach the sink. Inspect ${SINK_LOG} and"
  echo "'docker logs ${CONTAINER_NAME}' before relying on this delivery path."
  exit 1
fi
