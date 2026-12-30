#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-004 baseline — a realistic webapp tree where exactly one file is
# world-writable. Static assets are world-readable (normal, not the finding).
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /srv/webapp
install -d -o root -g root -m 0755 /srv/webapp/public
install -d -o root -g root -m 0755 /srv/webapp/public/css
install -d -o root -g root -m 0755 /srv/webapp/uploads
install -d -o root -g root -m 0755 /srv/webapp/config

printf 'body { font-family: sans-serif; }\n' > /srv/webapp/public/css/style.css
printf '<html><body>JumpToTech Bank — webapp</body></html>\n' > /srv/webapp/public/index.html
chmod 644 /srv/webapp/public/css/style.css /srv/webapp/public/index.html

printf 'placeholder\n' > /srv/webapp/uploads/.gitkeep
chmod 644 /srv/webapp/uploads/.gitkeep

cat > /srv/webapp/config/app.conf <<'EOF'
listen_port=8080
log_level=info
EOF
chmod 644 /srv/webapp/config/app.conf

cat > /srv/webapp/config/database-credentials.conf <<'EOF'
db_host=db-internal.jumptotech.local
db_user=webapp
db_password=changeme-2026
EOF
chown student:student /srv/webapp/config/database-credentials.conf
chmod 666 /srv/webapp/config/database-credentials.conf

install -d -o student -g student -m 0755 /home/student/analysis
cat > /home/student/analysis/permission-audit.txt <<'EOF'
SENSITIVE_FILE=
ORIGINAL_MODE=
EOF
chown student:student /home/student/analysis/permission-audit.txt
chmod 644 /home/student/analysis/permission-audit.txt
