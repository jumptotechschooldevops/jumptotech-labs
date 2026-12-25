#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
A1 sam member=editors
A2 sam member=temps
A3 editors allow=read,write
A4 temps deny=write
A5 owners allow=delete
DATA
cat > /home/student/case/report.txt <<'REPORT'
RIGHT=
DENIED=
GROUP=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
M1 jo member=sales; M2 jo member=temp; M3 sales allow=read,edit; M4 temp deny=read. Give remaining right and the denying row.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
