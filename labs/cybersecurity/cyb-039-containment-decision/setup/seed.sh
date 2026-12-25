#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
J1 endpoint db1 confirmed active
J2 asset db1 role=primary replica=db2
J3 health db2 state=ready
J4 plan A isolate_primary outage=yes
J5 plan B failover_then_isolate outage=no
J6 plan C observe_only outage=no
DATA
cat > /home/student/case/report.txt <<'REPORT'
PLAN=
DESTINATION=
ISOLATE=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt
