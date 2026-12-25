#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-010 baseline — a multi-stage incident: initial access via a weak
# password on svc-deploy from 203.0.113.99, followed by two persistence
# mechanisms (a rogue SSH key and a backdoor cron job). All synthetic.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /var/log/jumptotech
log=/var/log/jumptotech/incident-auth.log
: > "$log"

printf '2026-11-03T02:01:04+00:00 build-host SUCCESS user=tnguyen source=198.51.100.9\n' >> "$log"

for i in $(seq 1 6); do
  printf '2026-11-03T02:1%d:%02d+00:00 build-host FAILED user=svc-deploy source=203.0.113.99 reason=bad_password\n' \
    "$i" "$(( (i * 11) % 60 ))" >> "$log"
done
printf '2026-11-03T02:17:40+00:00 build-host SUCCESS user=svc-deploy source=203.0.113.99\n' >> "$log"
printf '2026-11-03T06:00:00+00:00 build-host SUCCESS user=tnguyen source=198.51.100.9\n' >> "$log"

chmod 0644 "$log"

id -u svc-deploy >/dev/null 2>&1 || useradd -r -M -s /usr/sbin/nologin svc-deploy

install -d -o root -g root -m 0755 /opt/audit/ssh
cat > /opt/audit/ssh/authorized_keys <<'EOF'
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILongStandingDeployKeyPlaceholder deploy@jumptotech
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIRogueAttackerKeyPlaceholderValue attacker-persistence
EOF
chmod 0644 /opt/audit/ssh/authorized_keys
chown root:root /opt/audit/ssh/authorized_keys

cat > /opt/audit/jumptotech-backdoor <<'EOF'
*/5 * * * * root /opt/fictional/unapproved-job
EOF
chmod 0644 /opt/audit/jumptotech-backdoor

install -d -o student -g student -m 0755 /home/student/findings
cat > /home/student/findings/incident-report.txt <<'EOF'
INITIAL_ACCESS_IP=
COMPROMISED_ACCOUNT=
LOGIN_TIME=
RETAINED_JOB=
EOF
chown student:student /home/student/findings/incident-report.txt
chmod 0644 /home/student/findings/incident-report.txt

cat > /opt/audit/health-check <<'DATA'
0 6 * * * root /opt/fictional/health-check
DATA
chmod 0644 /opt/audit/health-check

# Fail provisioning before student access if the initial target is missing.
test -s /opt/audit/jumptotech-backdoor
printf '%s\n' 'observed /opt/audit/jumptotech-backdoor' > /opt/cyb-observed
chmod 0444 /opt/cyb-observed
