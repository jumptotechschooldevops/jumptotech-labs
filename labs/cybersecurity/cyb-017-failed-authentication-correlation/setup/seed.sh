#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-017 baseline — one attacker (203.0.113.140) trying account "rpatel" on
# both the web portal and the VPN within the same hour, mixed with ordinary
# unrelated noise on each system.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /var/log/jumptotech

web=/var/log/jumptotech/webportal-auth.log
: > "$web"
printf '2026-11-20T13:01:02+00:00 webportal SUCCESS user=customer442 source=192.0.2.80\n' >> "$web"
printf '2026-11-20T13:05:10+00:00 webportal FAILED user=rpatel source=203.0.113.140 reason=bad_password\n' >> "$web"
printf '2026-11-20T13:05:22+00:00 webportal FAILED user=rpatel source=203.0.113.140 reason=bad_password\n' >> "$web"
printf '2026-11-20T13:10:00+00:00 webportal SUCCESS user=customer910 source=192.0.2.91\n' >> "$web"
chmod 0644 "$web"

vpn=/var/log/jumptotech/vpn-auth.log
: > "$vpn"
printf '2026-11-20T13:02:45+00:00 vpn SUCCESS user=dlee source=10.5.0.14\n' >> "$vpn"
printf '2026-11-20T13:22:08+00:00 vpn FAILED user=rpatel source=203.0.113.140 reason=bad_password\n' >> "$vpn"
printf '2026-11-20T13:22:19+00:00 vpn FAILED user=rpatel source=203.0.113.140 reason=bad_password\n' >> "$vpn"
printf '2026-11-20T13:40:00+00:00 vpn SUCCESS user=tnguyen source=10.5.0.22\n' >> "$vpn"
chmod 0644 "$vpn"

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/correlation-report.txt <<'EOF'
SHARED_SOURCE_IP=
SHARED_ACCOUNT=
AFFECTED_SYSTEMS=
WEB_FIRST=
VPN_FIRST=
EOF
chown student:student /home/student/analysis/correlation-report.txt
chmod 0644 /home/student/analysis/correlation-report.txt
