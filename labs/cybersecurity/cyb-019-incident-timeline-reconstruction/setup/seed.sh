#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-019 baseline — four evidence excerpts from one incident, each one
# event, deliberately out of filename order. Correct chronological order:
# access (14:02) -> escalation (14:09) -> persistence (14:21) -> exfiltration (15:47).
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o student -g student -m 0755 /home/student/evidence
install -d -o student -g student -m 0755 /home/student/analysis

cat > /home/student/evidence/auth-log-excerpt.txt <<'EOF'
Authentication log excerpt — build-host-02

2026-11-24T14:02:17+00:00 SUCCESS user=svc-deploy source=203.0.113.91
  (first successful login for this account from this source in 90 days)
EOF

cat > /home/student/evidence/process-log-excerpt.txt <<'EOF'
Process audit excerpt — build-host-02

2026-11-24T14:09:44+00:00 svc-deploy (uid 1004) executed: sudo -i
  Result: elevated to root shell. svc-deploy has no documented reason to
  need an interactive root shell as part of its normal job.
EOF

cat > /home/student/evidence/file-integrity-excerpt.txt <<'EOF'
File integrity monitor excerpt — build-host-02

2026-11-24T14:21:02+00:00 CREATED /etc/cron.d/jumptotech-maintenance
  New scheduled job created by root shell session started at 14:09:44.
  Survives a reboot — this is how the access was kept rather than lost
  the next time the host restarted.
EOF

cat > /home/student/evidence/network-transfer-excerpt.txt <<'EOF'
Network transfer log excerpt — build-host-02

2026-11-24T15:47:30+00:00 OUTBOUND transfer=1.8GB dst=203.0.113.91 port=443
  protocol=https duration=340s
  Largest single outbound transfer from this host in the last 30 days.
EOF

chown -R student:student /home/student/evidence
find /home/student/evidence -type f -exec chmod 644 {} \;

cat > /home/student/analysis/incident-timeline.txt <<'EOF'
STAGE_1=
STAGE_2=
STAGE_3=
STAGE_4=
EVIDENCE_1=
EVIDENCE_2=
EVIDENCE_3=
EVIDENCE_4=
EOF
chown student:student /home/student/analysis/incident-timeline.txt
chmod 0644 /home/student/analysis/incident-timeline.txt
