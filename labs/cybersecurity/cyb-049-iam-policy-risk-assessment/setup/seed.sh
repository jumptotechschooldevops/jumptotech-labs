#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
T1 release approved=write:staging
P1 release allow write:*
P2 release deny write:archive
P3 audit allow read:*
R1 staging owner=build
R2 archive owner=records
R3 payroll owner=finance
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
RESOURCE=
RULE=
SCOPE=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Write all except records and hr. Inventory hr, records, ops, it. Approved ops only. Give excess target.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
