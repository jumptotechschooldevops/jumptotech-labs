#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
V1 ledger build=108 minimum=110 exposure=internal
V2 kiosk build=112 minimum=110 exposure=public
V3 portal build=107 minimum=110 exposure=public
V4 mail build=110 minimum=110 exposure=public
DATA
cat > /home/student/case/report.txt <<'REPORT'
HOST=
GAP=
COUNT=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt
