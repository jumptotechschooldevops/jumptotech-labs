#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
I1 orders-db attached=g1,g2 dbport=5432
I2 test-db attached=g3 dbport=5432
R1 g1 tcp 5432 source=app
R2 g2 tcp 443 source=world
R3 g2 tcp 5400-5500 source=world
R4 g3 tcp 5432 source=world
R5 g1 udp 5432 source=world
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
REMOVE=
GROUP=
KEEP=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
DB TCP 5000. X grants world UDP 5000, Y grants world TCP 4990–5000. Give exposure rule.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
