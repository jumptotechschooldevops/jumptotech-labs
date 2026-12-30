#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-003 baseline — a synthetic auth log with exactly one brute-force
# compromise: 9 FAILED attempts then 1 SUCCESS from 203.0.113.77 against
# mgarcia. A second, unrelated source (198.51.100.20) has failed attempts
# against jsmith that never succeed — a deliberate red herring.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /var/log/jumptotech
log=/var/log/jumptotech/auth-events.log
: > "$log"

# Ordinary daily noise: legitimate admins logging in successfully.
printf '2026-09-02T08:01:03+00:00 admin-portal SUCCESS user=asmith source=198.51.100.5\n' >> "$log"
printf '2026-09-02T08:14:51+00:00 admin-portal SUCCESS user=tnguyen source=198.51.100.9\n' >> "$log"
printf '2026-09-02T09:02:17+00:00 admin-portal SUCCESS user=asmith source=198.51.100.5\n' >> "$log"

# Red herring: a couple of failed logins against a different account that
# never succeed — not the incident the student is asked to find.
printf '2026-09-02T09:40:02+00:00 admin-portal FAILED user=jsmith source=198.51.100.20 reason=bad_password\n' >> "$log"
printf '2026-09-02T09:40:19+00:00 admin-portal FAILED user=jsmith source=198.51.100.20 reason=bad_password\n' >> "$log"

# The real compromise: 9 FAILED attempts then 1 SUCCESS, same IP, same account.
for i in $(seq 1 9); do
  printf '2026-09-02T03:1%d:%02d+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password\n' \
    "$i" "$(( (i * 7) % 60 ))" >> "$log"
done
printf '2026-09-02T03:19:58+00:00 admin-portal SUCCESS user=mgarcia source=203.0.113.77\n' >> "$log"

# More ordinary noise after the incident, so the log does not end on it.
printf '2026-09-02T10:05:44+00:00 admin-portal SUCCESS user=tnguyen source=198.51.100.9\n' >> "$log"

chmod 0644 "$log"

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/incident.txt <<'EOF'
SOURCE_IP=
FAILED_ATTEMPTS=
OBSERVED_ACCOUNT=
FIRST_FAILURE=
SUCCESS_TIME=
EOF
chown student:student /home/student/analysis/incident.txt
chmod 644 /home/student/analysis/incident.txt
