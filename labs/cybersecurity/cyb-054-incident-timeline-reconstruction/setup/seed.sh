#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
C1 workstation clock=UTC+4min
A1 app 14:04 file-open
E1 workstation 14:06 login
N1 gateway 14:09 upload
A1 app 14:04 file-open retry
E2 workstation 14:12 export
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
ORDER=
FIRST=
SPAN=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Host fast by 7 minutes reports 12:03. Give UTC HH:MM.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
