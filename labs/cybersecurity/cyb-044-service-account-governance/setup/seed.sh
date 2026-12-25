#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
S1 svc-post owner=none age_days=122
S2 svc-print owner=it age_days=150
S3 svc-sync owner=none age_days=32
J1 invoice-run identity=svc-post team=billing
J2 print-run identity=svc-print team=office
J3 archive identity=svc-post team=records
J4 sync identity=svc-sync team=ops
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
IDENTITY=
JOBS=
OVERDUE=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
svc-a unowned 90 days; svc-b unowned 91 days. Give first rotation target.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
