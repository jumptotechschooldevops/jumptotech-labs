#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
K1 ava deny
K2 ben deny
K3 ava allow
K4 ava deny
K5 ben allow
K6 ava deny
K7 ben deny
DATA
cat > /home/student/case/report.txt <<'REPORT'
USER=
HITS=
GROUPS=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
d deny; e deny; d allow; e deny; d deny; e deny. Lower threshold to 2. Give qualifying counts as d-count,e-count.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
