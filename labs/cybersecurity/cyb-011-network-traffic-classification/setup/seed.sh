#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-011 baseline — a synthetic connection log with a realistic mix of
# services, including exactly 4 flows on the insecure Telnet port (23).
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /var/log/jumptotech
log=/var/log/jumptotech/connections.log
: > "$log"

add() { printf '%s src=%s dst=%s dst_port=%s\n' "$1" "$2" "$3" "$4" >> "$log"; }

add 2026-11-10T09:01:02+00:00 10.20.1.11 10.20.2.5   22
add 2026-11-10T09:01:05+00:00 10.20.1.12 10.20.2.6   80
add 2026-11-10T09:01:09+00:00 10.20.1.13 10.20.2.7   443
add 2026-11-10T09:01:14+00:00 10.20.1.14 10.20.2.8   443
add 2026-11-10T09:01:20+00:00 10.20.1.15 10.20.2.9   3389
add 2026-11-10T09:01:25+00:00 10.20.1.16 10.20.2.10  80
add 2026-11-10T09:01:31+00:00 10.20.1.17 10.20.2.11  23
add 2026-11-10T09:01:40+00:00 10.20.1.17 10.20.2.11  23
add 2026-11-10T09:01:48+00:00 10.20.1.18 10.20.2.12  443
add 2026-11-10T09:02:03+00:00 10.20.1.19 10.20.2.13  22
add 2026-11-10T09:02:11+00:00 10.20.1.20 10.20.2.11  23
add 2026-11-10T09:02:22+00:00 10.20.1.20 10.20.2.11  23
add 2026-11-10T09:02:30+00:00 10.20.1.21 10.20.2.14  80

chmod 0644 "$log"

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/traffic-classification.txt <<'EOF'
INSECURE_PROTOCOL_NAME=
INSECURE_PROTOCOL_PORT=
FLOW_COUNT=
EOF
chown student:student /home/student/analysis/traffic-classification.txt
chmod 0644 /home/student/analysis/traffic-classification.txt

cat > /home/student/analysis/services.txt <<'DATA'
22 ssh encrypted shell
23 telnet cleartext terminal
80 http plain web
443 https encrypted web
DATA
