#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
A1 07:00-07:20 report payroll alerts=0
B1 payroll last_heartbeat=06:59
B2 mail last_heartbeat=07:19
Q1 payroll expected=60 received=0
Q2 mail expected=60 received=60
T1 approved mail maintenance
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
FEED=
MISSING=
AGE=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
No alerts. Delivery expected 44, received 41. Give shortfall and hold or close.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
