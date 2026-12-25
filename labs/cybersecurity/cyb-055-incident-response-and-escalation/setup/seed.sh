#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
A1 16:00 detection case=q7
A2 16:05 confirmed case=q7 data=customer
A3 16:07 page case=q7 team=primary
A4 16:09 ack case=q8 team=primary
A5 16:14 status case=q7 ack=none
R1 customer fallback=privacy
R2 internal fallback=operations
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
TEAM=
FALLBACK=
DEADLINE=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Customer confirmed 11:52, page 11:55, no ack. Give fallback and update times HH:MM.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
