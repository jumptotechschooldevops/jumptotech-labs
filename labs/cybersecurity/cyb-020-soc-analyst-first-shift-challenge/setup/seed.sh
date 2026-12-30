#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-020 baseline — three alerts (one real, two routine), a running
# malicious process matching the real alert, and a firewall policy the
# student must extend. The "malicious" binary is a harmless bash loop.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o student -g student -m 0755 /home/student/alerts
cat > /home/student/alerts/shift-queue.txt <<'EOF'
ALERT-A
Asset: payments-api (criticality: critical)
Trigger: port scan detected, no successful connection
Status: unconfirmed; routine

ALERT-B
Asset: build-host-02 (criticality: medium)
Trigger: unknown process /tmp/.svc/collector running and sending data
  outbound TCP 443 to 203.0.113.212 every 30 seconds
Status: CONFIRMED — process is active right now; data is actively leaving
  the network

ALERT-C
Asset: internal-wiki (criticality: low)
Trigger: one failed login, followed by a successful login from the same
  workstation minutes later
Status: unconfirmed; likely the user mistyped their own password; routine
EOF
chown student:student /home/student/alerts/shift-queue.txt
chmod 0644 /home/student/alerts/shift-queue.txt

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/prioritization-rule.txt <<'EOF'
Rank confirmed ongoing harm first, then confirmed historical impact, then unconfirmed activity. Break ties by asset criticality (critical, high, medium, low), then alert ID ascending. Volume alone never establishes impact.
EOF
chmod 0644 /opt/audit/prioritization-rule.txt

install -d -m 0700 /tmp/.svc
cat > /tmp/.svc/collector <<'EOF'
#!/bin/bash
# Synthetic stand-in for this lab only. Does nothing but idle.
while true; do sleep 30; done
EOF
chmod 0755 /tmp/.svc/collector
nohup /tmp/.svc/collector --exfil-target=203.0.113.212 \
  >/tmp/.svc/.run.log 2>&1 < /dev/null &
seed_pid=$!
disown

install -d -o root -g root -m 0755 /etc/jumptotech
cat > /etc/jumptotech/firewall-rules.txt <<'EOF'
ALLOW tcp * 443
ALLOW tcp * 22
ALLOW udp * 53
DENY all * *
EOF
chmod 0644 /etc/jumptotech/firewall-rules.txt

install -d -o student -g student -m 0755 /home/student/findings
cat > /home/student/findings/shift-report.txt <<'EOF'
REAL_ALERT_ID=
MALICIOUS_PROCESS_PATH=
BLOCKED_IP=
EOF
chown student:student /home/student/findings/shift-report.txt
chmod 0644 /home/student/findings/shift-report.txt

# Fail provisioning before student access if the initial target is missing.
kill -0 "$seed_pid"
ps -p "$seed_pid" -o args= | grep -Fq -- /tmp/.svc/collector
printf '%s\n' 'observed /tmp/.svc/collector' > /opt/cyb-observed
chmod 0444 /opt/cyb-observed
