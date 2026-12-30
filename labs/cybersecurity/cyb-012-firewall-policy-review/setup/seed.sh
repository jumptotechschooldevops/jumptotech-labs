#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-012 baseline — a firewall rule file with a broad allow-all rule ahead
# of the specific rules that were meant to matter.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /etc/jumptotech
cat > /etc/jumptotech/firewall-rules.txt <<'EOF'
# JumpToTech Bank — payments segment firewall policy
# Written during INC-2026-0441 and never cleaned up.
ALLOW all all
ALLOW tcp 443
ALLOW tcp 5432
ALLOW udp 53
DENY all all
EOF
chmod 0644 /etc/jumptotech/firewall-rules.txt
