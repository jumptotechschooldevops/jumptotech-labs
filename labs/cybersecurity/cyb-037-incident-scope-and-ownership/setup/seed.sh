#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
Q1 edr fin1 confirmed impact=unknown
Q2 edr fin2 blocked
Q3 edr hr1 confirmed impact=unknown
Q4 cmdb fin1 owner=payments critical=yes
Q5 cmdb fin2 owner=payments critical=yes
Q6 cmdb hr1 owner=people critical=no
DATA
cat > /home/student/case/report.txt <<'REPORT'
FIRST=
TEAM=
COUNT=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
E1 critical confirmed impact=unknown; E2 medium confirmed impact=loss. Give ID with observed loss, then critical asset event ID.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
