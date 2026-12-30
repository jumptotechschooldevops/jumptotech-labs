#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
W1 08:10 ws4 mia 4625 type=10
W2 08:11 ws4 mia 4624 type=3
W3 08:13 ws4 mia 4624 type=10
W4 08:15 ws5 eli 4624 type=2
DATA
cat > /home/student/case/report.txt <<'REPORT'
USER=
HOST=
MINUTES=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
R1 07:54 host=h1 user=kim 4625 type=10; R2 07:55 host=h1 user=kim 4624 type=3; R3 08:01 host=h1 user=kim 4624 type=10. Give failure ID, remote success ID and elapsed minutes.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
SUCCESS_ID=
TRANSFER=
FIELDS
