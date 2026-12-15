# Private beta operations

**BETA-P0-018.** How to run JumpToTech Labs for the private beta, about five
concurrent students, and how to tell when it is unhealthy. Start here. The
alert runbooks (RB-01…RB-21) go deeper on one alert each. When something is
already wrong, go to [private-beta-incident-response.md](private-beta-incident-response.md),
which is organised by what you see (A–U).

| | |
|---|---|
| **Capacity contract** | `MAX_ACTIVE_SESSIONS=5`, `MAX_ACTIVE_SESSIONS_PER_STUDENT=1` |
| **Public exposure** | 443 (HTTPS) and 80 (redirect, ACME) only — BETA-P0-012/017 |
| **Operator access** | AWS Systems Manager access; Grafana through an authorized tunnel to `127.0.0.1:3001` |
| **Unattended restart** | `restart: on-failure:5` on every production service (§6.1). A manually stopped service may restart when the Compose guard runs; a service that fails 5 times in a row stays down until an operator restarts it |
| **Alert delivery** | **DECISION REQUIRED** (§8). Until decided, alerts are seen only in Grafana and `amtool` |
| **Proven** | Rules, alerts, dashboard queries and exposure are tested in CI (`npm test`, `scripts/check-observability.sh`, `make secrets-check`). The production overlay renders with `docker compose config`. Five concurrent students on the real runtime pass the release gate `make beta-validate` ([five-student-beta-validation.md](five-student-beta-validation.md), BETA-P0-019) |
| **Not proven** | Controlled startup and recovery on the production host. Linux recovery validation is required before student admission. |

---

## 1. The production command

Run everything from the checkout the stack was started from, as a user that can
run `docker` (root-equivalent — choose the account accordingly). Define these
once per shell; they work in bash and zsh:

```bash
cd /srv/jumptotech-labs

prod() {
  docker compose \
    -f docker-compose.yml -f docker-compose.runtime.yml \
    -f docker-compose.observability.yml \
    -f docker-compose.production.yml -f docker-compose.production-observability.yml \
    --profile observability "$@"
}

# One PromQL expression, answered by Prometheus from inside its own container.
q() { prod exec -T prometheus promtool query instant http://127.0.0.1:9090 "$1"; }

# A service's readiness, asked from inside its container: ready api 9400,
# ready terminal 9401, ready sandboxd 9402.
ready() {
  prod exec -T "$1" node -e \
    "fetch('http://127.0.0.1:$2/readyz').then(async r => { console.log(r.status, await r.text()); process.exit(r.ok ? 0 : 1) })"
}

# Alerts Alertmanager currently holds.
alerts() { prod exec -T alertmanager amtool alert query --alertmanager.url=http://127.0.0.1:9093; }

# The api's operator socket (apps/api/src/operator.ts): `ops status`,
# `ops sessions [--recent]`, `ops session <id>`, `ops end <id> --yes`, and
# `ops access …` for lab access (docs/commercial-access.md §6).
ops() { prod exec -T api node /app/node_modules/.bin/tsx apps/api/src/operator-cli.ts "$@"; }
```

`ops` talks to a Unix socket inside the api container. It is on no network and
needs no credential: only someone who can `docker exec` into the api can use
it. It shows sessions by id, lab, status and times, and the owner by internal
user id only. `ops end` is the **only** supported way to end another person's
lab (§7).

The order of the `-f` files matters (the production overlay's port resets must
follow the observability overlay). Prometheus and Alertmanager are unreachable
from outside their own containers in production, which is why `q` and `alerts`
use `exec` rather than a URL.

### 1.1 First start

> **On a new host, do not start from this list.** Follow the full host procedure
> in [production-host-readiness.md §15](../development/production-host-readiness.md):
> it adds what this list assumes — host prerequisites, `DOCKER_SOCKET_GID`, the
> NetworkPolicy attestation for this `.env`, `make production-preflight` before
> the first start and `make private-beta-smoke` after it. This list is the
> short form for a host that has already passed that procedure.

1. `.env` holds the production values: `PUBLIC_ORIGIN`, the OIDC settings,
   every secret (`make secrets` generates missing ones, including
   `OBSERVABILITY_SCRAPE_TOKEN` and `GRAFANA_ADMIN_PASSWORD`), `RUNTIME_OWNER_ID`,
   `MAX_ACTIVE_SESSIONS=5`, `MAX_ACTIVE_SESSIONS_PER_STUDENT=1`, and
   `BACKUP_STATUS_DIR` (§1.2).
2. The TLS certificate is installed: [production-tls.md](production-tls.md).
3. `make observability-token` — writes the scrape token where Prometheus reads it.
4. The backup status directory exists, owned by the account the backup job runs
   as, **before** the stack starts (otherwise Docker creates it owned by root and
   the job cannot write it):
   ```bash
   sudo install -d -m 0755 -o jtt-ops /srv/jumptotech/backups/status
   ```
5. `make secrets-check` — every service receives exactly its secrets and ports.
6. `prod up -d --build`, then §2 — including the two capacity gauges, which are
   the only place the ceiling from step 1 can be read back from the running
   platform.
7. Optional until §8 is decided: install the alert destination,
   [alertmanager/secrets/README.md](../../infrastructure/observability/alertmanager/secrets/README.md).

### 1.2 Scheduled jobs on the host

The backup schedule from
[postgres-backup-restore.md §5.3](postgres-backup-restore.md), with the status
directory added, and a weekly verification of the newest archive:

```cron
# /etc/cron.d/jumptotech-db — backups daily 03:17, verification Sundays 05:17,
# in the host's time zone (cron's; UTC only if the host runs in UTC)
17 3 * * *  jtt-ops  cd /srv/jumptotech-labs && BACKUP_DIR=/srv/jumptotech/backups/postgres BACKUP_STATUS_DIR=/srv/jumptotech/backups/status scripts/db-backup.sh >>/var/log/jumptotech/db-backup.log 2>&1
17 5 * * 0  jtt-ops  cd /srv/jumptotech-labs && BACKUP_DIR=/srv/jumptotech/backups/postgres BACKUP_STATUS_DIR=/srv/jumptotech/backups/status scripts/db-restore.sh --verify-only "$(ls -1t /srv/jumptotech/backups/postgres/*.dump | head -1)" >>/var/log/jumptotech/db-verify.log 2>&1
```

`BACKUP_STATUS_DIR` must be the same path in `.env` (the api mounts it) and in
both jobs. The NetworkPolicy attestation must also be re-proven before it ages
out (RB-18); its cadence is DECISION REQUIRED (§8).

### 1.3 Grafana

```bash
ssh -L 3001:127.0.0.1:3001 <operator>@<host>
```

Then `http://127.0.0.1:3001` → **JTT — Private Beta Operations**. The user is
`GRAFANA_ADMIN_USER` (default `admin`) and the password is `GRAFANA_ADMIN_PASSWORD`
from `.env`.

---

## 2. Platform health check

Five minutes, before every class and after any change.

```bash
prod ps                        # every service Up; web and postgres (healthy)
alerts                         # nothing critical
ops status                     # "new labs: YES", slots free, launches not paused
ready api 9400                 # 200, database and lab_registry ok
ready terminal 9401
ready sandboxd 9402            # 200, runtime ok
q 'jtt_sessions_capacity_limit'       # 5, and jtt_sessions_per_student_limit 1
q 'jtt_sessions_per_student_limit'
q 'jtt:sessions_headroom:count'
q 'jtt:tls_certificate_expiry:seconds / 86400'
q 'jtt:backup_age:seconds / 3600'
q 'jtt_network_isolation_attestation_valid'
```

**Read the two limit gauges, not just the headroom.** `MAX_ACTIVE_SESSIONS`
defaults to `20` (`.env.example`, `apps/api/src/config.ts`), and a deployment
whose `.env` is missing the line from §1.1 runs with that ceiling and looks
perfectly healthy: headroom reads 20, no alert fires, and the first sign is a
host sized for five students carrying four times the sandboxes. The gauges are
the deployed values, read from the running api — which is why they belong in
the check that runs before every class rather than in a file somebody edited
once.

Then open the dashboard and read it top to bottom. Every row is one of these
questions:

| # | Question | Where | Signal |
|---|---|---|---|
| 1 | Is the public application reachable? | Row 2, "HTTPS check" | `jtt_tls_check_status{check="served"}` — from inside the host (see §9) |
| 2 | Is HTTPS/TLS healthy? | Row 2 | `jtt_tls_check_status`, `jtt_tls_check_findings` |
| 3 | Is the certificate close to expiry? | Row 2 | `jtt:tls_certificate_expiry:seconds` |
| 4 | Is the API healthy? | Row 1 | `up{job="api"}`, `jtt_readyz_ok{service="api"}` |
| 5 | Is the terminal service healthy? | Row 1 | `up{job="terminal"}` |
| 6 | Is sandboxd / the runtime healthy? | Row 1 | `up{job="sandboxd"}`, `jtt_sandboxd_runtime_up` |
| 7 | Is PostgreSQL healthy? | Row 1 | `jtt_db_up`; `prod ps postgres` |
| 8 | Is Kubernetes reachable? | Providers dashboard | `jtt_provider_available{provider="kubernetes"}` |
| 9 | How many sessions are active? | Row 3 | `jtt_sessions_active` |
| 10 | How close to the limits? | Row 3 | `jtt:sessions_headroom:count`, `jtt_sessions_per_student_limit` |
| 11 | Are starts failing? | Row 4 | `jtt_lab_start_outcome_total` |
| 12 | Are resets failing? | Row 4 | `jtt_lab_reset_outcome_total{outcome="failed"}` |
| 13 | Are ends / cleanup failing? | Rows 4, 5 | `jtt_lab_end_outcome_total{outcome="pending"}`, `jtt_reaper_last_sweep_errors` |
| 14 | Are sessions stuck? | Row 3 | `jtt_sessions_oldest_status_age_seconds` |
| 15 | Is the reaper failing? | Row 5 | `jtt:reaper_seconds_since_success`, `jtt_reaper_teardown_incomplete_total` |
| 16 | Are sandbox creations failing more? | Row 4; Providers | `outcome="provision_failed"`, `jtt_sandboxd_runtime_ops_total` |
| 17 | Are isolation checks failing? | Row 6 | `jtt_network_isolation_attestation_valid`, `jtt_sandboxd_scope_denials_total` |
| 18 | Are auth/OIDC failures abnormal? | Row 6 | `jtt:auth_rejected:increase10m`, `jtt_auth_callback_total` |
| 19 | TLS / JWKS / runtime dependency failures? | Rows 1, 2, 6 | `jtt_tls_check_status`, `jtt_oidc_jwks_fetch_total`, `jtt_sandboxd_runtime_up` |
| 20 | Is disk dangerous? | Row 8 | `jtt:host_filesystem_available:ratio` |
| 21 | Is memory/CPU dangerous? | Row 8 | `jtt:host_memory_available:ratio`, `jtt:host_load5_per_cpu:ratio` |
| 22 | Is the backup recent enough? | Row 7 | `jtt:backup_age:seconds{operation="backup"}` |
| 23 | Has a backup/restore check failed? | Row 7 | `jtt_backup_last_failure_timestamp_seconds`, `BackupVerifyFailed` |

### 2.1 The operator's day

| When | Do | You are looking for |
|---|---|---|
| **Daily** (any time) | §2 without the dashboard; `q 'jtt:backup_age:seconds / 3600'` | Backup under 24 h old, no firing alert, disk (`q 'jtt:host_filesystem_available:ratio'`) above 0.2 |
| **Before class** (30 minutes before) | All of §2 and the dashboard; `ops sessions` | `new labs: YES`; no leftover sessions from yesterday (a session older than `MAX_SESSION_MINUTES` is a stuck teardown: RB-17); launches not paused (RB-21) |
| **During class** | Keep `alerts` and the dashboard open. Run `ops status` when a student reports a problem | Capacity (`slots`), `DEGRADED` sessions, the first failing component |
| **A student reports a problem** | [incident-response §2.T](private-beta-incident-response.md) | Their session in `ops sessions`, by lab and start time |
| **Several students report problems** | [incident-response §2.U](private-beta-incident-response.md) | The first red item in §2 |
| **After class** | `ops sessions`; `make private-beta-diagnostics` if anything went wrong | Slots returning to zero as students end or idle out |

A service that was just re-created (`prod up -d api`) can take minutes to
listen on a busy host, because the api transpiles its TypeScript at startup.
225 seconds was measured on a laptop at load 20. `prod ps` shows
`health: starting` meanwhile, and that is not a failure. It becomes a failure
when the status turns `unhealthy`, which happens only after the start period
(300 s) and five failed checks.

---

## 3. Should students stop launching labs?

Tell the cohort to stop launching labs, and reduce new launches as far as the
platform allows (below), when any of these is true:

| Condition | Why | Runbook |
|---|---|---|
| `DatabaseDown` | Nothing a student does is recorded | RB-02 |
| `ScopeDenialDetected`, or managed sandboxes of another owner you cannot explain (RB-05 §4b) | A boundary is being tested | RB-08 |
| `NetworkIsolationNotAttested` | Kubernetes labs already refuse — say so; other tracks may continue | RB-18 |
| `TlsEdgeUnhealthy` or the certificate has expired | Browsers refuse the site anyway | RB-15 |
| `HostDiskSpaceCritical` or `HostMemoryCritical` | New sandboxes make it worse and can take PostgreSQL down | RB-19 |
| `ReaperStalled` with no free slots | Slots will not come back on their own | RB-05 |
| `LabStartsFailingHard` for more than 15 minutes | Students are being turned away anyway | RB-03 |

Keep going, and fix it today, for: `BackupStale`, `BackupLastRunFailed`,
`TlsCertificateRenewalDue`, the stuck-session warnings, `HostDiskSpaceLow`.

### Stopping new launches

**The stop-launches switch** refuses every Start Lab and leaves running labs
alone: their terminals, Verify, Reset and End keep working.

1. **Tell the cohort.** Always first.
2. **Pause launches:** set `LAB_LAUNCHES_PAUSED=true` in `.env`, then
   `prod up -d api`. Every Start Lab is answered `503 LAB_LAUNCHES_PAUSED`, and
   the student sees "New labs are paused". Nothing is written or counted for a
   refused start. Confirm it took effect:
   ```bash
   prod exec -T api node -e "fetch('http://127.0.0.1:4000/health').then(r=>r.json()).then(b=>console.log(b.data.sessions))"
   ```
   `launchesPaused: true`. The api logs `lab.start.paused` for each refusal.
   `ops status` then reads `launches paused: YES` and `new labs: NO`. The
   gauge `jtt_lab_launches_paused` is 1, and `LabLaunchesPaused` fires after
   30 minutes so that a pause cannot be forgotten (RB-21).

   `prod up -d api` re-creates the api container. Students with a lab open keep
   their workspace and terminal while it restarts (the web app shows "Cannot
   reach the labs API right now" until it is back), and the edge finds the new
   container by itself; `prod restart web` is **not** needed.
3. **Reduce, rather than stop, new launches:** set `MAX_ACTIVE_SESSIONS=1` in
   `.env` and `prod up -d api`. While at least one session is live a Start is
   refused with `LAB_CAPACITY_REACHED`; as soon as none is live, the next Start
   succeeds. (`MAX_ACTIVE_SESSIONS=0` is refused at startup.) Restore `5` and
   `prod up -d api` afterwards. **Docker track only:** `DOCKER_TRACK_ENABLED=false`
   the same way; the other tracks still launch. **First, drain it, not just
   flip the flag:** the reaper's sweep skips any provider that is `enabled:
   false` (`services/lab-orchestrator/src/session/reaper.ts`), on the
   reasoning that a disabled provider never started a sandbox — true only if
   it was disabled from the very first start. If Docker ran enabled before
   this change, any Docker sandbox still active when you flip the flag
   becomes invisible to the reaper from that point on: not reclaimed, not
   alerted on, not found by anything. Before setting
   `DOCKER_TRACK_ENABLED=false` on a host that has ever run it `true`: end
   every live Docker session through the platform first (never by hand —
   `ops sessions` lists them), then confirm with
   `docker ps --filter label=jumptotech.io/component=docker-sandbox` that
   none remain, and only then restart the api with the flag off.
4. **Take the site down:** `prod stop web`. This is not a launch gate: every
   student loses the site, running labs included (they are reclaimed later by
   idle expiry). Use it only for §3's security rows.

### Restoring normal operation

1. The reason for stopping is gone: §2 is green, apart from the pause itself.
2. `LAB_LAUNCHES_PAUSED=false` in `.env` (or delete the line), restore
   `MAX_ACTIVE_SESSIONS=5` if you lowered it, and `DOCKER_TRACK_ENABLED` if you
   changed it.
3. `prod up -d api`. Wait for `ready api 9400` to answer 200. On a busy host
   this can take a few minutes (§2.1).
4. `ops status`: `launches paused: no`, `new labs: YES`, and the slot count you
   expect. `q 'jtt_lab_launches_paused'` reads 0.
5. If you stopped the site: `prod start web`, then `prod ps web` shows healthy.
6. Tell the cohort. Write down when it started and ended (incident-response §5).

---

## 4. A student cannot start a lab

1. Which refusal did they get? The UI shows the error code; the log has it:
   ```bash
   prod logs --since 30m api | grep '"event":"lab.start.failed"' | tail -20
   q 'sum by (outcome) (increase(jtt_lab_start_outcome_total[30m]))'
   ```
2. By `outcome`:
   - `student_limit_reached` (`STUDENT_SESSION_LIMIT_REACHED`) — the student
     already holds a lab, often in another tab or browser. They open it and press
     **End Lab**, or wait for idle expiry (20 minutes). Not a platform fault.
   - `capacity_reached` — the platform is full: §5.
   - `provider_unavailable` — the substrate for that track is down: RB-09, RB-06;
     for Kubernetes check RB-18 first.
   - `provision_failed` — the substrate is up and creation failed: RB-03.
   - `platform_error` — the start failed before the substrate was asked;
     almost always the database (RB-02). The log line's `code` names it.
   - `unauthorized` — sign-in: RB-14.
   - `access_denied` (`ACCESS_NOT_ACTIVE`) — signed in, but their lab access
     is not ACTIVE: `ops access find --email <address>`, then `ops access show
     <user-id>`, which says why and what to run
     ([commercial-access.md §8](../commercial-access.md#8-diagnosing-an-access-problem)).
     Not a platform fault.
   - No `lab.start.failed` line, and the student saw "Your sign-in could not be
     checked right now" (`AUTH_UNAVAILABLE`, 503): the request never reached
     Start. The database that holds sign-ins is unreachable. RB-02.
3. If the log shows nothing, the request never reached the API: `prod ps web`,
   RB-15, then RB-01.

## 5. Session capacity reached

```bash
ops status                     # slots held, by status
ops sessions                   # who holds each slot: lab, status, age, idle time
q 'max by (status) (jtt_sessions_oldest_status_age_seconds) / 60'
```

- Five `ACTIVE` sessions and five students working: the platform is full by
  design. There is no queue. Someone must end a lab. A student who has left
  without ending theirs can be ended for them: `ops end <session> --yes` (§7).
- A slot held by `ENDING`, `EXPIRING`, `RESETTING` or `DEGRADED` for a long time:
  [RB-17](RB-17-session-lifecycle.md). That slot comes back when the session is
  unstuck, not by raising the cap.
- Raise `MAX_ACTIVE_SESSIONS` only if the host has room ([RB-19](RB-19-host-pressure.md))
  and the change is agreed for the beta: [RB-04](RB-04-capacity.md).

## 6. Restarting platform components safely

Look at §2 first, and restart one component at a time.

### 6.1 What restarts by itself

Every production service carries `restart: on-failure:5`, so a crashed
container or an out-of-memory kill brings that container back without an
operator, up to 5 attempts. **A host reboot or a `dockerd` restart does
NOT bring the stack back by itself** — `on-failure` is never consulted by
Docker's daemon-start container reconciliation the way `unless-stopped` was.
Instead, `jtt-compose-guard.service` (a systemd oneshot, enabled at boot)
verifies `jtt-host-firewall.service`/`jtt-kind-firewall.service` have
actually loaded their rules (`scripts/wait-for-security-ready.sh` — checked
against the kernel, not just whether the units exited 0) and only then runs
`prod up -d --wait`. This closes the window where Docker used to restore
`unless-stopped` containers before the firewall was in place on a reboot.
Four things follow from the exact policy:

- **A manually stopped service may restart when the Compose guard runs.**
  Do not rely on `prod stop web` to preserve a maintenance window across
  host or Docker restarts. Keep student admission closed during maintenance.
- **A container that cannot start restarts in a loop, up to 5 times, then stays
  down.** The expected case is the web tier with no valid certificate: its
  gate fails closed, and it comes back on its own once
  [`make tls-install`](production-tls.md) has run — as long as that happens
  within 5 attempts. Read `prod logs --tail 50 web` rather than the repeated
  restarts.
- **The 5-attempt cap is a real limitation, not just the old infinite retry
  with a number attached.** A service failing for a *transient* reason (slow
  disk, postgres not yet accepting connections) can exhaust its 5 attempts and
  stay down even though the underlying condition would have cleared on
  attempt 6. Unlike `unless-stopped`, this does not self-heal — check
  `prod ps` for an `Exit` state, not only `unhealthy`, and run
  `prod up -d <service>` to restart it manually.
- **Coming back is not the same as being healthy.** `restart` returns a
  process; §2 is still what says the platform is serving. A service that
  restarted while students were working lost their in-flight work exactly as
  the table below describes.

**Rollback — operator approval required.** This restores the previous
automatic restart behavior and can reopen the startup exposure window.
Keep student admission closed and drain sessions before rollback.

To revert to the pre-2026-12 behavior: on the host, run
`sudo systemctl disable --now jtt-compose-guard.service`, remove
`/etc/systemd/system/jtt-compose-guard.service` and
`/etc/systemd/system/jtt-kind-recovery.service.d/10-controlled-recovery.conf`,
`sudo systemctl daemon-reload`, then change `restart: on-failure:5` back to
`restart: unless-stopped` in both `docker-compose.production.yml` and
`docker-compose.production-observability.yml` and `prod up -d` once by hand.
Nothing here touches data, volumes or the kind cluster itself. If
`harden-production-host.sh` step 4 has also run,
`sudo docker update --restart=on-failure:1 jumptotech-labs-control-plane`
restores Docker's own autonomous restart of the kind node (see below for why
that is no longer the default).

**Kind node recovery, corrected.** `scripts/kind-controlled-recovery.sh`
(the sole `ExecStart` of `jtt-kind-recovery.service` once the drop-in is
installed) never issues `systemctl restart jtt-kind-firewall.service`: that
unit requires and runs after `jtt-kind-recovery.service` itself, so a
synchronous restart issued from inside this unit's own `ExecStart` deadlocks
systemd (it cannot start kind-firewall until kind-recovery is "active", which
only happens once this script exits — which it cannot do while blocked
waiting on that restart). The script instead calls
`/usr/local/sbin/jtt-kind-firewall` directly, bypassing systemd's dependency
graph for that one step. `harden-production-host.sh` step 4 also disables
Docker's own restart policy on the kind node container
(`docker update --restart=no jumptotech-labs-control-plane`) — otherwise
Docker's restart manager can bring that container back on its own the moment
it exits, entirely outside this controlled path, with firewall rules still
bound to whatever interface the old container had.

The readiness marker (`/run/jtt/kind-ready`) is informational.
Recovery inserts destination-subnet DROP rules in DOCKER-USER,
preserving the metadata DROP as the first rule in each family.

This is not complete workload isolation. Same-node traffic,
outbound traffic and existing workloads require separate protection.
A partial cleanup failure can remove one family's temporary lockout
before another fails. The record is retained and readiness is refused.

Keep student admission closed and drain existing student sessions
before planned recovery. Unexpected recovery behavior must be
validated on Linux before admitting students.

`wait-for-security-ready.sh`'s
positive control (proving its own probe mechanism works before trusting a
metadata/kubelet-port result) targets the kind node's API server on port
6443, not SSH — sshd is disabled on this host, so port 22 is not a usable
signal. The same script also reads the kubelet-port (10250) DROP rule
directly from inside the kind node, for both `iptables` and `ip6tables`, and
checks it is not shadowed by an earlier `ACCEPT` on the same port.

`prod ps` shows a restart as a low uptime against an old `CREATED`.
`ServiceRestartLoop` alerts on api, terminal or sandboxd going down and up
repeatedly (`changes(up[15m]) >= 6`, [RB-01 §1.1](RB-01-service-down.md)), and
the smoke warns on Docker's own count (`stack.*-restarts`, from
`docker inspect -f '{{.RestartCount}}'`). What needs a host exporter, DECISION
REQUIRED (§8), is a per-container restart series for postgres, web and the
monitoring containers, which Prometheus does not scrape.

Development has no restart policy at all, on purpose: a container that died on
a laptop should stay dead where it can be read.

| Component | What students lose | Command | Check afterwards |
|---|---|---|---|
| api | In-flight requests. Sessions are durable; the reaper and the operations checks restart with it | `prod restart api` | `ready api 9400` |
| terminal | Every open shell; students reload the page | `prod restart terminal` | `ready terminal 9401` |
| sandboxd | Every container-track shell at once. **Not reflexively** — RB-01 §3 | `prod restart sandboxd` | `ready sandboxd 9402` |
| web | The site, for a few seconds; the certificate gate re-runs | `prod restart web` | `prod ps web` healthy; `q 'jtt_tls_check_status'` after 5 min |
| postgres | Everything, until it is healthy | `prod restart postgres` | `prod ps postgres` healthy; `ready api 9400` |
| prometheus, alertmanager, grafana | Nothing. Restart all three together: they share Prometheus's network namespace | `prod restart prometheus alertmanager grafana` | `alerts`; Grafana loads |
| Prometheus rules only | Nothing | `prod kill -s HUP prometheus` | `q 'up'` |
| Everything | Everything | `prod up -d` | §2 |

**Never** run `prod down -v`: `-v` deletes the PostgreSQL volume. To take the stack
down, `prod down` — and take a backup first
([postgres-backup-restore.md](postgres-backup-restore.md)).

## 7. Stuck sessions, cleanup, and the rest

| Symptom | Runbook |
|---|---|
| Sessions stuck in a status, resets failing | [RB-17](RB-17-session-lifecycle.md) |
| Launches paused and nobody lifted it | [RB-21](RB-21-launches-paused.md) |
| Anything a student or you can see going wrong | [incident response](private-beta-incident-response.md) |
| Cleanup stalled or erroring, leaks | [RB-05](RB-05-cleanup-and-leaks.md) |
| Sandbox runtime unhealthy | [RB-06](RB-06-sandboxd.md) |
| Database unhealthy | [RB-02](RB-02-database.md) |
| Certificate warning or failure | [RB-15](RB-15-tls-edge.md), [production-tls.md](production-tls.md) |
| Backup freshness or verification | [RB-16](RB-16-backups.md), [postgres-backup-restore.md](postgres-backup-restore.md) |
| Network isolation alarm | [RB-18](RB-18-network-isolation.md) |
| Host memory, disk, CPU | [RB-19](RB-19-host-pressure.md) |

Do not edit `lab_sessions` rows by hand. Every status change is a fenced
transition (BETA-P0-006/007); a hand edit can hand a sandbox to the wrong
teardown. The reaper recovers interrupted resets and ends; if it does not,
that is the incident.

### 7.1 Ending one student's lab for them

An ADMIN can do this from the browser: the classroom view's lab page, **End
this student's lab…** ([instructor-guide.md §4](instructor-guide.md#4-ending-a-students-lab)).
It is the same teardown as below, recorded with the account that asked. From
the host, when a student cannot end a broken lab themselves, has left one
running, or holds a `DEGRADED` or stuck `CREATING` session:

```bash
ops sessions                       # find it: lab, status, age, idle time
ops session <session>              # read it before you act
ops end <session> --yes            # tell the student first
```

This runs the same teardown as the reaper. It closes the student's shell,
deletes the sandbox through the provider's own label-checked destroy, and
records the session `EXPIRED` with the reason `ended by operator`. The
student's page says their environment expired. Their saved progress is kept.
The slot is free as soon as the sandbox is confirmed gone.

- `ended: … now EXPIRED` means it is done.
- `NOT YET: … is EXPIRING` means the provider did not confirm the delete. The
  session keeps its slot and the reaper retries on every sweep. RB-17 §4 if it
  stays.
- A teardown already in flight is finished as what it is, not relabelled:
  `ENDING` (the student pressed End and it stalled) as the student's End,
  `EXPIRING` (idle or time limit) with its own reason. The CLI says
  `finished: … was already being torn down`.
- A session that has already finished is refused
  (`SESSION_ALREADY_FINISHED`) and nothing is recorded as yours.
- It is logged (`ops.operator.session_ended`) and counted
  (`jtt_operator_actions_total{action="end_session"}`,
  `jtt_lab_end_total{reason="operator"}`).

Never `docker rm` a sandbox or `kubectl delete` a lab namespace by hand while
its session is live. The row keeps its slot, and the student's page keeps
showing a lab that no longer exists.

### 7.2 Granting, suspending and revoking a student's access

`ops access grant | suspend | restore | revoke <user-id> --by <you> --reason
<why>`, after `ops access find --email <address>` to get the id. Every change is
recorded with who and why; nothing is deleted. The full procedure, including
mistakes and auditing, is [commercial-access.md §6](../commercial-access.md#6-operator-runbook).
Never change access with SQL.

### 7.3 Collecting diagnostics

After any incident, before restarting anything if you can:

```bash
make private-beta-diagnostics ARGS="--since 1h"
```

This writes one sanitized archive under `~/jtt-diagnostics/` and prints its
path and sha256. What it contains and never contains is in
[incident-response §4](private-beta-incident-response.md). It checks itself for
this deployment's secret values before packaging and deletes the bundle if it
finds one. Send the archive, never `.env`, `docker inspect`,
`docker compose config` or raw logs.

### 7.4 Making someone an instructor or an administrator

Every account signs in as `STUDENT`; a sign-in never changes a role. An
`INSTRUCTOR` can read the classroom view (`#/classroom`); an `ADMIN` can also
end a student's lab from it. To change a role:

```bash
ops access find --email teacher@example.com     # the account's <user-id>; it must have signed in once
ops role show <user-id>
ops role set <user-id> INSTRUCTOR --by <you> --reason "teaches cohort 3"
```

The api applies it on that account's next request; the Classroom link appears
when they reload the page. `ops role set <user-id> STUDENT …` takes it away.
Each change is logged as `ops.operator.role_changed` (the account, before and
after, and in the message who and why) and counted
(`jtt_operator_actions_total{action="role_set"}`). Never change roles with SQL.

### 7.5 Signing a student out everywhere

A stolen or forgotten sign-in (a lost laptop, a shared machine left signed in,
a student removed from the course) is ended by deleting its server-side
record; the cookie is only an index into it.

```bash
ops sign-out <user-id> --by <you> --reason "laptop reported stolen"
```

Every browser signed in as that account is refused from its next request and
sees the sign-in page. Nothing else changes: the account may sign in again
(stop that with `ops access suspend`), and a lab already running keeps running
(`--end-sessions --yes` on suspend or revoke ends it). Logged as
`ops.operator.signed_out` (the account and how many sign-ins ended; who and why
in the message) and counted (`jtt_operator_actions_total{action="sign_out"}`).
Never delete `auth_sessions` rows with SQL.

## 8. DECISION REQUIRED

| Decision | Until it is made |
|---|---|
| **Where critical alerts are delivered and who is on call during the beta** | Decided (D6, 2026-12-13): PagerDuty, Events API v2, Free plan, service "JumpToTech Labs Production". The seam: `infrastructure/observability/alertmanager/secrets/pagerduty-routing-key` (see that directory's `README.md` for setup and the required trigger+resolve test before inviting students). Until it is installed every critical notification fails, and `AlertNotificationsFailing` fires to say so (read it with `alerts`; it cannot be delivered either). Non-critical alerts still go to the separate, still-open `webhook-url` seam below |
| **Where non-critical alerts are delivered** (a webhook, chat, mail) | Alerts are visible in Grafana and `amtool` only. The seam: `infrastructure/observability/alertmanager/secrets/webhook-url`. After installing a destination it must clear within 15 minutes; `AlertmanagerUnreachable` means Prometheus cannot reach Alertmanager at all |
| **An external uptime check** from outside the host (DNS, firewall, public route), independent of and complementary to the heartbeat row above — a free provider (e.g. UptimeRobot, Better Uptime's free tier) actively polling `https://<host>/` every few minutes, rather than passively waiting for the host's own check-in to stop. Owner picks the provider — no AWS resource or paid subscription required | Only the in-host edge check runs. P0-017's `npm run tls:check` from another machine is the ready-made manual probe; nothing automated polls from outside yet |
| **An external heartbeat ("dead man's switch") service** | The always-firing `Watchdog` is routed to `secrets/heartbeat-url` and nowhere else; until that file names a check-in service, a dead host, Docker daemon or monitoring stack alerts nobody ([RB-20](RB-20-watchdog.md)) |
| **Host-level exporter** (node_exporter or similar) for per-disk, per-process and network detail | The API's `/proc` and statfs gauges cover memory, load, Docker's filesystem and the backup filesystem only. A node exporter needs the host root filesystem mounted into a container, which this story deliberately did not do |
| **Attestation re-probe cadence** and who runs it (P0-015 D5) | Manual, before `NetworkIsolationAttestationAging` |
| **Off-host backup destination and encryption** (P0-013) | `jtt_backup_last_success_offhost` reads 0 and the dashboard says NO |
| **CA / ACME client** (P0-017) | Manual renewal before `TlsCertificateRenewalDue` |
| **Long-term metric and log retention** | 15 days of Prometheus data; logs are container stdout |
| **Who may sign in** — the api admits any account the OIDC issuer authenticates ([authentication.md §4.7](../authentication.md)) | Under `ACCESS_POLICY=entitlement` (the production default) only accounts granted with `ops access grant` may **use** labs; anyone the issuer admits can still sign in and browse the catalog. The access decisions still open are [commercial-access.md §12](../commercial-access.md#12-operator-decisions-required) |
| **Production host sizing and capacity acceptance** | Nothing is proven about any server. Measure with the five-student host procedure ([production-host-readiness.md §13](../development/production-host-readiness.md)) |

## 9. Limitations

- The TLS edge check connects to the web container across the compose network.
  It proves nginx serves a valid certificate for `PUBLIC_ORIGIN`; it cannot see
  DNS, a firewall, or the public route (§8).
- Grafana answers a login page to the other containers on the default network
  (api, terminal, sandboxd, web). Anonymous access, sign-up and basic-auth API
  access are off and brute-force protection is on; Prometheus and Alertmanager
  are not reachable from them at all.
- Host metrics are read by the API container: `container_root` is Docker's
  storage. A host whose Docker data root or PostgreSQL volume is on a different
  filesystem from `/` inside containers reports only what Docker's root sees.
- Per-container CPU and memory are not measured (docs/observability.md §8).
- Pod Security admission denials (P0-016) show only as failed provisioning steps.
- No alert is proven to reach a person (§8).
- One host, one instance of each service: no failover. `restart: on-failure:5`
  (§6.1) brings a service back **on this host**; it moves nothing anywhere, and
  a host that is gone stays gone.
- Restarts are alerted on for the three scraped services only
  (`ServiceRestartLoop`). A crash-looping postgres, web or monitoring container
  shows in `prod ps` and the smoke's `stack.*-restarts`, not in an alert: there
  is no per-container restart series without a host exporter (§8).
