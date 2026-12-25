#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
G1 lia member=ops
G2 ops member=regional
G3 audit member=owners
G4 regional member=owners
G5 owners grant=approve
G6 ops grant=view
DATA
cat > /home/student/case/report.txt <<'REPORT'
FIRST=
GRANTOR=
EDGES=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
a member=g1; g1 member=g2; g2 grant=view. Give membership edge count and the granting group.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
