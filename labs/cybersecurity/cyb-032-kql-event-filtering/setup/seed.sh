#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
F1 08:58 mia failure
F2 09:00 sol failure
F3 09:01 eli success
F4 09:03 mia failure
F5 09:05 kai failure
DATA
cat > /home/student/case/report.txt <<'REPORT'
FIRST=
LAST=
COUNT=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
V1 09:04 pax failure; V2 09:05 mia failure; V3 09:00 tim failure. Apply the same window. Give projected user values in source order. No implicit result sort is guaranteed.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
