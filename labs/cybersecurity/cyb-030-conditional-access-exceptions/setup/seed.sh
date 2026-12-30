#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
M1 joy admin mfa=no exception=E7
M2 tom admin mfa=no exception=E8
M3 ash reader mfa=no exception=none
M4 sui admin mfa=yes exception=none
E7 expires=2026-05-04
E8 expires=2026-05-02
DATA
cat > /home/student/case/report.txt <<'REPORT'
USER=
EXCEPTION=
EXPIRES=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
Review on May 8. Admin exceptions A through May 7 and B through May 8. Give valid ID and expired ID, in that order.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
