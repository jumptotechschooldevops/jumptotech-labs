#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
B1 atlas public=yes block=yes class=restricted
B2 delta public=yes block=no class=restricted
B3 wiki public=yes block=no class=public
R1 atlas anonymous GET 403 bytes=0
R2 delta anonymous GET 200 bytes=620
R3 delta employee GET 200 bytes=700
R4 wiki anonymous GET 200 bytes=90
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
BUCKET=
BYTES=
EVENT=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Private A blocks public access. Restricted B allows public. Anonymous B GET 200 bytes=7, B GET 403 bytes=0. Give confirmed bytes.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
