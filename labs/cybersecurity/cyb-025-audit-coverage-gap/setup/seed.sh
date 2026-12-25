#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
C1 ws7 logon success=on failure=off
C2 ws7 account success=on failure=on
C3 ws8 logon success=on failure=on
C4 ws8 account success=off failure=on
DATA
cat > /home/student/case/report.txt <<'REPORT'
HOST=
CONTROL=
OUTCOME=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
F1 audit enabled; F2 event generated; F3 collector received=0 after closure. Give the last confirmed step ID and missing step (configuration, generation or reception).
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
