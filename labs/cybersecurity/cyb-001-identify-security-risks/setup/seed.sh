#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-001 baseline — three deliberately planted permission risks on a
# synthetic finance-app host, plus a blank worksheet for the findings.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /opt/finance-app
install -d -o root -g root -m 0755 /opt/finance-app/scripts
install -d -o root -g root -m 0755 /opt/finance-app/config
install -d -o student -g student -m 0755 /home/student/findings

cat > /opt/finance-app/release-notes.txt <<'EOF'
JumpToTech finance-app — release notes

v2.4.0 — fixed a rounding error in the settlement report.
v2.4.1 — rotated the database connection pool size.
EOF
chown student:student /opt/finance-app/release-notes.txt
chmod 666 /opt/finance-app/release-notes.txt

cat > /opt/finance-app/scripts/backup.sh <<'EOF'
#!/bin/bash
# Nightly backup of the finance-app database dump directory.
tar -czf /var/backups/finance-app-$(date +%F).tar.gz /opt/finance-app/data 2>/dev/null || true
EOF
chown student:student /opt/finance-app/scripts/backup.sh
chmod 4755 /opt/finance-app/scripts/backup.sh

cat > /opt/finance-app/config/app.env <<'EOF'
DATABASE_HOST=db-internal.jumptotech.local
DATABASE_USER=finance_app
DATABASE_PASSWORD=TRAINING-FICTIONAL-PASSWORD-0001
API_SIGNING_KEY=FICTIONAL_TRAINING_KEY_NOT_REAL_0000
EOF
chown student:student /opt/finance-app/config/app.env
chmod 644 /opt/finance-app/config/app.env

cat > /home/student/findings/risk-report.txt <<'EOF'
WORLD_WRITABLE_FILE=
SUID_SCRIPT=
EXPOSED_CREDENTIAL_FILE=
EOF
chown student:student /home/student/findings/risk-report.txt
chmod 644 /home/student/findings/risk-report.txt
