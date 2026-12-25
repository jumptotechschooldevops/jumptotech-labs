#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
R1 01:58 event=a user=lee outcome=deny
R2 01:59 event=b user=lee outcome=deny
R3 02:00 event=b user=lee outcome=deny
R4 02:01 event=c user=lee outcome=allow
R5 02:02 event=d user=luz outcome=deny
R6 02:03 event=e user=lee outcome=deny
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
UNIQUE=
RAW=
REPEATED=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
For cy: deny a, deny b, deny a, allow c. Give raw denials and unique denials.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
