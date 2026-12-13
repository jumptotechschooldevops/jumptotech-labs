# Alertmanager secrets

`webhook-url` holds the URL Alertmanager posts **non-critical** alerts to (the
`default` receiver — critical alerts are routed to PagerDuty instead, see
`pagerduty-routing-key` below), as a file with no trailing newline.
`alertmanager.yml` reads it through `webhook_configs.url_file`, so the
destination never appears in committed configuration, in `docker compose
config` output, or in this repository.

Where non-critical alerts go is **DECISION REQUIRED** — see
`docs/runbooks/private-beta-operations.md` §8. Until this file exists,
Alertmanager logs a failed notification for every alert group and the alerts are
visible only in Grafana and through `amtool`.

To install one, on the host:

```bash
umask 077
printf '%s' 'https://hooks.example.invalid/…' > infrastructure/observability/alertmanager/secrets/webhook-url
# Alertmanager runs as nobody (65534) and must be able to read it.
chmod 644 infrastructure/observability/alertmanager/secrets/webhook-url
docker compose … kill -s HUP alertmanager   # reload; see the runbook for the full command
```

## heartbeat-url

The check-in URL of an external "dead man's switch" service, in the same form
(no trailing newline, `0644`). The always-firing `Watchdog` alert is sent there
every five minutes and nowhere else (`alertmanager.yml`, first route); the
service tells a person when the check-ins stop — the host, Docker, Prometheus
or Alertmanager has died, which no other alert can report. Which service is
DECISION REQUIRED as well; see `docs/runbooks/RB-20-watchdog.md`.

```bash
umask 077
printf '%s' 'https://heartbeat.example.invalid/…' > infrastructure/observability/alertmanager/secrets/heartbeat-url
chmod 644 infrastructure/observability/alertmanager/secrets/heartbeat-url
docker compose … kill -s HUP alertmanager
```

Both files are mounted read-only into the `alertmanager` service only
(`infrastructure/secret-distribution.json` → `credentialMounts`).

## pagerduty-routing-key

The destination for **critical** alerts (D6, decided 2026-12-13, superseding
the earlier Telegram decision — Telegram is fully removed, not kept
alongside this). Holds the PagerDuty Events API v2 routing key, no trailing
newline, `0644` — same discipline as the files above: `alertmanager.yml`
reads it through `pagerduty_configs.routing_key_file`, so the key never
appears in committed configuration or in a container's environment listing.

Setup, on the PagerDuty Free plan (no paid subscription required):

```text
1. Sign up / sign in at pagerduty.com (Free plan).
2. Services → + New Service.
   Name: "JumpToTech Labs Production"
   Integration: "Events API v2" (select this on the integration step — do
   not use "Prometheus", which is a different, older integration type with
   a different payload shape than Alertmanager's native pagerduty_configs).
   Escalation policy: whichever default the Free plan offers — the Free
   plan supports one user, so there is nobody else to escalate to yet.
3. On the new service's "Integrations" tab, open the Events API v2
   integration and copy its "Integration Key" — this is the routing key.
```

```bash
umask 077
printf '%s' 'the-integration-key-pagerduty-gave-you' > infrastructure/observability/alertmanager/secrets/pagerduty-routing-key
chmod 644 infrastructure/observability/alertmanager/secrets/pagerduty-routing-key
docker compose … kill -s HUP alertmanager   # reload; see the runbook for the full command
```

Deduplication and auto-resolution need no setup here — they are automatic
behavior of Alertmanager's `pagerduty_configs` receiver (see the comment in
`alertmanager.yml`), not a PagerDuty-side configuration step.

`scripts/validate-alert-delivery.sh` only proves this receiver's config is
syntactically valid and Alertmanager starts healthy with it — it does not
send a real PagerDuty event, the same way it never sent a real Telegram
message. **Before inviting students**, separately prove the real service
works end to end: trigger a test event, confirm an incident opens in
PagerDuty, then resolve it and confirm the incident auto-resolves. The
quickest way, without touching Alertmanager at all, is PagerDuty's own
Events API v2 directly:

```bash
ROUTING_KEY="$(cat infrastructure/observability/alertmanager/secrets/pagerduty-routing-key)"
DEDUP_KEY="jtt-pagerduty-test-$(date +%s)"

# Trigger — expect a new incident in PagerDuty within seconds.
curl -s -X POST https://events.pagerduty.com/v2/enqueue \
  -H 'Content-Type: application/json' \
  -d "{\"routing_key\":\"${ROUTING_KEY}\",\"event_action\":\"trigger\",\"dedup_key\":\"${DEDUP_KEY}\",\"payload\":{\"summary\":\"JTT PagerDuty test — trigger\",\"source\":\"manual-test\",\"severity\":\"critical\"}}"

# Resolve the same dedup_key — expect that same incident to auto-resolve.
curl -s -X POST https://events.pagerduty.com/v2/enqueue \
  -H 'Content-Type: application/json' \
  -d "{\"routing_key\":\"${ROUTING_KEY}\",\"event_action\":\"resolve\",\"dedup_key\":\"${DEDUP_KEY}\"}"
```

Confirm in the PagerDuty console that the incident opened on the first call
and auto-resolved on the second before relying on this path for a real
critical alert.
