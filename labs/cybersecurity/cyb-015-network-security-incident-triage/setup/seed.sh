#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-015 baseline — a port scan from one external IP across many ports,
# followed by exactly one allowed connection from that IP on port 5432, plus
# the literal SOC triage rule that makes the severity a lookup, not a guess.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /var/log/jumptotech

scan=/var/log/jumptotech/connection-scan.log
: > "$scan"
ports=(21 22 23 25 80 443 3306 3389 5432 8080 8443 9200)
t=0
for p in "${ports[@]}"; do
  printf '2026-11-18T03:%02d:%02d+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=%s result=refused\n' \
    "$(( 10 + t / 60 ))" "$(( t % 60 ))" "$p" >> "$scan"
  t=$(( t + 5 ))
done
chmod 0644 "$scan"

allow=/var/log/jumptotech/firewall-allow.log
: > "$allow"
printf '2026-11-18T03:22:40+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=5432 action=ALLOW\n' >> "$allow"
printf '2026-11-18T03:25:00+00:00 src=10.20.1.11 dst=10.40.1.9 dst_port=443 action=ALLOW\n' >> "$allow"
printf '2026-11-18T03:28:12+00:00 src=10.20.1.12 dst=10.40.1.9 dst_port=443 action=ALLOW\n' >> "$allow"
chmod 0644 "$allow"

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/triage-rules.txt <<'EOF'
JumpToTech Bank — SOC Tier 1 Triage Rules (literal, apply as written)

P1 — a port scan against a host, followed by any successful (allowed)
     connection from the same source address. Required action: isolate_host.

P2 — a port scan against a host with no successful connection afterwards.
     Required action: block_source_ip.

P3 — a single refused connection attempt with no scan pattern and no
     successful connection. Required action: log_only.
EOF
chmod 0644 /opt/audit/triage-rules.txt

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/triage-report.txt <<'EOF'
SOURCE_IP=
ALLOWED_PORT=
SEVERITY=
RECOMMENDED_ACTION=
EOF
chown student:student /home/student/analysis/triage-report.txt
chmod 0644 /home/student/analysis/triage-report.txt
