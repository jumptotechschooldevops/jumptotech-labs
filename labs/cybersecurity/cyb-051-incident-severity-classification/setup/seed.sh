#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
S1 checkout critical=yes
S2 wiki critical=no
S3 billing critical=yes
M1 11:00 checkout down
M2 11:03 checkout recovered
M3 11:01 wiki down
M4 11:02 billing down
M5 11:12 billing down
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
SERVICE=
MINUTES=
P2_COUNT=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
A critical service has been down 9 minutes. Give severity now and one minute later if unresolved.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
