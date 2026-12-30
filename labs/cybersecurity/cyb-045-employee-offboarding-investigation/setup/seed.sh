#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
H1 13:00 leaver=isa
D1 13:01 isa directory=disabled
S1 12:40 isa session=r7 state=issued
S2 12:42 isa session=r8 state=issued
S3 12:59 isa session=r7 state=revoked
A1 13:03 isa session=r7 result=denied
A2 13:08 isa session=r8 result=success
A3 13:09 max session=m2 result=success
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
SESSION=
EVENT=
MINUTES=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Disabled 10:58. Session g denied 11:01, h succeeded 11:03. Give surviving session and minutes.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
