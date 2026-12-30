#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
T1 simulation campaign=learn
D1 campaign=learn user=ada delivered
D2 campaign=bill user=ray delivered
D3 campaign=bill user=zoe blocked
D4 campaign=bill user=ivy delivered
C1 campaign=learn user=ada clicked
C2 campaign=bill user=ivy clicked
C3 campaign=bill user=scanner automated
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
CAMPAIGN=
DELIVERED=
PRIORITY=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
R received and clicked. V blocked. W received only. Give delivery count and human clicks.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
