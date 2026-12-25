#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
Z1 patch api1 build=18 required=18
Z2 monitor api1 clean_min=25
Z3 owner api1 approval=yes
Z4 patch api2 build=19 required=18
Z5 monitor api2 clean_min=40
Z6 owner api2 approval=yes
Z7 monitor api1 clean_min=10 stale=yes
DATA
cat > /home/student/case/report.txt <<'REPORT'
RELEASE=
HOLD=
WAIT=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt
