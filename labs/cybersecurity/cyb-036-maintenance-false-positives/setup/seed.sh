#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
B1 change=77 host=lab1 window=12:00-12:20 job=backup
B2 12:10 lab1 job=backup volume=500
B3 12:12 lab2 job=backup volume=80
B4 12:15 lab1 job=backup volume=700
B5 12:23 lab1 job=backup volume=90
DATA
cat > /home/student/case/report.txt <<'REPORT'
HOST_MISMATCH=
LATE=
COVERED=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt
