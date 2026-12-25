#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
L1 Login ws2 mia
L2 Login ws3 sol
L3 Login ws2 eli
L4 Login ws4 joe
A1 Asset ws2 high
A2 Asset ws3 low
A3 Asset ws5 high
DATA
cat > /home/student/case/report.txt <<'REPORT'
HOST=
PAIRS=
USERS=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt
