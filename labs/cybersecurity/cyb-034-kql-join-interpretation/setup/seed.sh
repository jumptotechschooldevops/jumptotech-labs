#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
L1 Login ws2 mia
L2 Login ws3 sol
L3 Login ws2 mia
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

cat > /home/student/case/transfer.txt <<'DATA'
Logins h5 ann, h5 ann, h5 bob, h6 eli. Assets h5 high, h6 low. Give high-risk inner join pairs and distinct users.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
