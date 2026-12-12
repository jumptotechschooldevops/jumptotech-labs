# Alertmanager secrets

`webhook-url` holds the URL Alertmanager posts alerts to, as a file with no
trailing newline. `alertmanager.yml` reads it through `webhook_configs.url_file`,
so the destination never appears in committed configuration, in `docker compose
config` output, or in this repository.

Where alerts go is **DECISION REQUIRED** — see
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

## telegram-bot-token

The destination chosen for the private beta (D6, 2026-12-12). Holds the bot's
API token (from `@BotFather`), no trailing newline, `0644` — same discipline
as the files above: `alertmanager.yml` reads it through
`telegram_configs.bot_token_file`, so the token never appears in committed
configuration or in a container's environment listing.

```bash
# 1. In Telegram, message @BotFather: /newbot, name it, copy the token it gives you.
umask 077
printf '%s' '123456789:AAyourtokenhere' > infrastructure/observability/alertmanager/secrets/telegram-bot-token
chmod 644 infrastructure/observability/alertmanager/secrets/telegram-bot-token

# 2. Find the chat id to send to: add the bot to the chat/channel/group it
#    should post in, send it any message there, then:
curl -s "https://api.telegram.org/bot$(cat infrastructure/observability/alertmanager/secrets/telegram-bot-token)/getUpdates" \
  | node -e "process.stdin.once('data', d => console.log(JSON.parse(d).result.map(u => u.message?.chat?.id)))"

# 3. Put that id in alertmanager.yml's two `chat_id: 0` placeholders (default
#    and heartbeat receivers) — replacing 0, which Telegram refuses, so a
#    forgotten edit fails loudly instead of silently. This one line is not a
#    secret in the same sense as the token (it identifies a chat, not a
#    credential), so unlike the token it is a literal in committed config.
docker compose … kill -s HUP alertmanager   # reload
```

Run `scripts/validate-alert-delivery.sh` first against a disposable bot/chat
you control, not the real one, to prove the receiver and chat id are right
before relying on it — same as for the webhook destination.
