#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
E1 14:00 collect item=log7 to=ana digest=aa
E2 14:04 transfer item=log7 from=ana to=li digest=aa
E3 14:05 transfer item=log8 from=jo to=tom digest=bb
E4 14:07 transfer item=log7 from=ana to=jo digest=aa
E5 14:09 store item=log7 from=jo digest=aa
DATA
cat > /home/student/case/report.txt <<'REPORT'
EXPECTED=
RECORDED=
EVENT=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
Collect to A digest=x. Transfer from B to C digest=x. Give expected sender and whether alteration is proven (yes/no).
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
