#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-016 baseline — five alerts; ALERT-003 is the only one combining a
# critical asset with confirmed (not merely suspected) impact.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o student -g student -m 0755 /home/student/alerts
cat > /home/student/alerts/alert-queue.txt <<'EOF'
ALERT-001
Asset: dev-sandbox-07 (criticality: low)
Trigger: port scan detected
Status: no successful connection; 1 occurrence today

ALERT-002
Asset: marketing-website (criticality: medium)
Trigger: repeated 404 responses from one IP
Status: suspected scraping; 340 occurrences in the last hour

ALERT-003
Asset: payments-database (criticality: critical)
Trigger: anomalous large data export by a service account
Status: CONFIRMED — 2.1 GB of customer records exfiltrated to an external IP; 1 occurrence today

ALERT-004
Asset: internal-wiki (criticality: low)
Trigger: multiple failed logins from one employee workstation
Status: suspected forgotten password; 6 occurrences in the last hour

ALERT-005
Asset: payments-database (criticality: critical)
Trigger: unusually high query volume from an approved reporting job
Status: suspected scheduled batch job running late; no data left the network; 1 occurrence today
EOF
chmod 0644 /home/student/alerts/alert-queue.txt

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/prioritization-rule.txt <<'EOF'
JumpToTech Bank — SOC Tier 1 Alert Prioritization Rule

Rank alerts by two factors, in this order:
1. Asset criticality (critical > medium > low).
2. Among alerts on assets of equal criticality, confirmed impact outranks
   suspected or unconfirmed activity.

Alert volume (how many times something fired) does not by itself change
priority — a single confirmed critical-asset incident outranks hundreds of
unconfirmed low-asset alerts.

When a confirmed-impact alert exists on a critical asset, it is always
worked first. The stated reason for ranking it first is always
"confirmed_impact_on_critical_asset".
EOF
chmod 0644 /opt/audit/prioritization-rule.txt

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/priority-decision.txt <<'EOF'
TOP_PRIORITY_ALERT=
REASON=
EOF
chown student:student /home/student/analysis/priority-decision.txt
chmod 0644 /home/student/analysis/priority-decision.txt
