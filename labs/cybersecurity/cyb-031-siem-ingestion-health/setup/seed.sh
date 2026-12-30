#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
I1 auth sent=80 received=80 delay_min=7
I2 dns sent=60 received=42 delay_min=1
I3 proxy sent=50 received=50 delay_min=2
I4 vpn sent=90 received=90 delay_min=5
DATA
cat > /home/student/case/report.txt <<'REPORT'
SOURCE=
MISSING=
DELAYED=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
Open batch. mail sent=40 received=24 latency=8 minutes, threshold=5. Give current shortfall, late or timely, and provisional or final.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
