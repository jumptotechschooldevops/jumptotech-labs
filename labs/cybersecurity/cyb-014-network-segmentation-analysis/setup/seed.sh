#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-014 baseline — a flat three-zone network configuration where none of
# the zones are isolated, plus the auditor's notes on what each zone is for.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /etc/jumptotech
cat > /etc/jumptotech/network-zones.conf <<'EOF'
# JumpToTech Bank — branch network zone map
# zone=finance
finance.isolated=false

# zone=staff
staff.isolated=false

# zone=guest
guest.isolated=false
EOF
chmod 0644 /etc/jumptotech/network-zones.conf

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/segmentation-notes.txt <<'EOF'
Approved paths (symmetric)
staff <-> finance permitted
guest <-> staff forbidden
finance <-> guest forbidden
EOF
chmod 0644 /opt/audit/segmentation-notes.txt
