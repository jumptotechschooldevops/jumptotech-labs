#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
T1 approved target=ivy group=admins until=11:00
T2 approved target=leo group=readers until=12:00
D1 10:20 add actor=kim target=ivy group=admins
D2 10:30 add actor=kim target=leo group=admins
D3 10:31 add actor=kim target=leo group=readers
DATA
cat > /home/student/case/report.txt <<'REPORT'
ACTOR=
TARGET=
GROUP=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
T9 user=leo admins through 15:00; D7 leo added to admins 15:01. Give change ID and authorized or expired.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
