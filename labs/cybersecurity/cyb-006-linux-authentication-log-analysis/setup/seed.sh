#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-006 baseline — a synthetic sshd auth log with one credential-spraying
# source (198.51.100.200: 10 FAILED attempts across 5 distinct accounts,
# never succeeds) and one legitimate user who mistypes twice then succeeds.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /var/log/jumptotech
log=/var/log/jumptotech/sshd-auth.log
: > "$log"

printf '2026-10-01T07:58:11+00:00 bastion SUCCESS user=tnguyen source=198.51.100.9\n' >> "$log"
printf '2026-10-01T08:00:02+00:00 bastion SUCCESS user=asmith source=198.51.100.5\n' >> "$log"

# Legitimate retries: not the incident.
printf '2026-10-01T08:10:15+00:00 bastion FAILED user=dlee source=198.51.100.5 reason=bad_password\n' >> "$log"
printf '2026-10-01T08:10:33+00:00 bastion FAILED user=dlee source=198.51.100.5 reason=bad_password\n' >> "$log"
printf '2026-10-01T08:10:51+00:00 bastion SUCCESS user=dlee source=198.51.100.5\n' >> "$log"

# Credential spray: one IP, five distinct accounts, two attempts each, none succeed.
accounts=(admin root backup deploy test)
minute=20
for acct in "${accounts[@]}"; do
  for try in 1 2; do
    printf '2026-10-01T08:%02d:%02d+00:00 bastion FAILED user=%s source=198.51.100.200 reason=bad_password\n' \
      "$minute" "$(( (minute * 3 + try) % 60 ))" "$acct" >> "$log"
  done
  minute=$(( minute + 1 ))
done

printf '2026-10-01T09:30:00+00:00 bastion SUCCESS user=tnguyen source=198.51.100.9\n' >> "$log"

chmod 0644 "$log"

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/spray-report.txt <<'EOF'
SOURCE_IP=
FAILED_ATTEMPTS=
ACCOUNTS_TARGETED=
FIRST_FAILURE=
LAST_FAILURE=
EOF
chown student:student /home/student/analysis/spray-report.txt
chmod 0644 /home/student/analysis/spray-report.txt
