#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
M1 09:00 method-add user=jo device=d8
M2 09:01 method-add user=pat device=d7
M3 09:02 challenge-deny user=jo device=d1
M4 09:04 login-success user=jo device=d8 session=s41
M5 09:05 login-success user=pat device=d7 session=s53
C1 09:08 callback user=jo rejects=d8
C2 09:09 callback user=pat confirms=d7
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
DEVICE=
SESSION=
MINUTES=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Method u added at 08:56 and used 09:04, rejected on callback. Give elapsed minutes.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
