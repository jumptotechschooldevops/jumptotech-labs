#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
U1 finn enabled=yes idle=91 owner=none
U2 vera enabled=no idle=180 owner=none
U3 batch enabled=yes idle=130 owner=finance
U4 tess enabled=yes idle=90 owner=none
U5 neo enabled=yes idle=101 owner=none
DATA
cat > /home/student/case/report.txt <<'REPORT'
OLDEST=
DAYS=
COUNT=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt
