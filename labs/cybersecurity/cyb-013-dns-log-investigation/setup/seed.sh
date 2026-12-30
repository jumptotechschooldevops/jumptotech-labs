#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-013 baseline — a synthetic DNS query log with ordinary browsing noise
# plus exactly 12 evenly-spaced beacon queries from one workstation.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /var/log/jumptotech
log=/var/log/jumptotech/dns-queries.log
: > "$log"

add() { printf '%s src=%s query=%s\n' "$1" "$2" "$3" >> "$log"; }

add 2026-11-12T08:02:11+00:00 10.30.4.21 search-engine.example
add 2026-11-12T08:04:50+00:00 10.30.4.22 cdn-assets.example
add 2026-11-12T08:07:33+00:00 10.30.4.21 software-updates.example
add 2026-11-12T08:12:05+00:00 10.30.4.23 mail.jumptotech.local
add 2026-11-12T08:19:44+00:00 10.30.4.22 news-site.example

for i in $(seq 0 11); do
  minute=$(( 8 + i * 5 ))
  hour=$(( 9 + minute / 60 ))
  min=$(( minute % 60 ))
  printf '2026-11-12T%02d:%02d:00+00:00 src=10.30.4.47 query=sync-east.example\n' "$hour" "$min" >> "$log"
done
for m in 00 10 20 30 40 50; do
  add "2026-11-12T09:${m}:00+00:00" 10.30.4.28 updates.example
done

add 2026-11-12T14:01:02+00:00 10.30.4.24 weather.example
add 2026-11-12T14:05:19+00:00 10.30.4.25 cdn-assets.example

chmod 0644 "$log"

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/dns-investigation.txt <<'EOF'
SUSPICIOUS_DOMAIN=
QUERY_COUNT=
CLIENT=
INTERVAL_MIN=
EOF
chown student:student /home/student/analysis/dns-investigation.txt
chmod 0644 /home/student/analysis/dns-investigation.txt
