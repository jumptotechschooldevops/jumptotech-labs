#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-014 baseline — a flat three-zone network configuration where none of
# the zones are isolated, plus the auditor's notes on what each zone is for.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /etc/jumptotech
cat > /etc/jumptotech/network-zones.conf <<'EOF'
# JumpToTech Bank — branch network zone map
zone=finance
finance.isolated=false

zone=staff
staff.isolated=false

zone=guest
guest.isolated=false
EOF
chmod 0644 /etc/jumptotech/network-zones.conf

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/segmentation-notes.txt <<'EOF'
JumpToTech Bank — Branch Network Segmentation Review

finance: runs the payment application. Only staff should reach it.
staff: employee workstations. Needs to reach finance for daily work.
guest: public Wi-Fi in the branch lobby. Should reach the internet only —
       it has no legitimate reason to reach finance or staff directly.

Current state: all three zones are flat (isolated=false everywhere), so a
device on guest Wi-Fi can reach the finance zone directly. Finding:
isolate the guest zone from all other internal zones; leave the
finance<->staff path open, since that is a legitimate, required path.
EOF
chmod 0644 /opt/audit/segmentation-notes.txt
