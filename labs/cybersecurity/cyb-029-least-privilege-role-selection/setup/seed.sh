#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
R1 viewer read
R2 responder read,comment,close
R3 reviewer read,comment
R4 manager read,comment,close,delete
DATA
cat > /home/student/case/report.txt <<'REPORT'
ROLE=
REMOVE=
RETAIN=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
Require read and triage. X read,close; Y read,triage; Z read,triage,delete. Give the least privileged role and number of rights.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
