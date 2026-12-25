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
Asset: dev-sandbox-03 (criticality: low)
Trigger: port scan detected, no successful connection
Status: unconfirmed; routine

ALERT-B
Asset: build-host-02 (criticality: high)
Trigger: unknown process /tmp/.svc/collector running and sending data
  outbound to 203.0.113.212 every 30 seconds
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
JumpToTech Bank — SOC Tier 1 Alert Prioritization Rule

Rank alerts by two factors, in this order:
1. Asset criticality (critical/high > medium > low).
2. Among alerts of equal criticality, confirmed and ongoing impact outranks
   unconfirmed or routine activity.

An alert marked CONFIRMED with activity described as currently active or
ongoing is always the one to work first, regardless of how routine the
other alerts in the queue look.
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
disown

install -d -o root -g root -m 0755 /etc/jumptotech
cat > /etc/jumptotech/firewall-rules.txt <<'EOF'
# JumpToTech Bank — build-host-02 firewall policy
ALLOW tcp 443
ALLOW tcp 22
ALLOW udp 53
DENY all all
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
