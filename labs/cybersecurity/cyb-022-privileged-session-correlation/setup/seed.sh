#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
P1 ws1 logon id=38 user=nora
P2 ws2 logon id=38 user=ben
P3 ws1 logon id=42 user=ava
P4 ws1 special_privileges id=38
P5 ws2 logoff id=38
DATA
cat > /home/student/case/report.txt <<'REPORT'
USER=
HOST=
SESSION=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt
