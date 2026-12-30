#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
H1 nia finance->sales effective=04-01
H2 tim finance->sales effective=04-01
E1 payroll-read user=nia
E2 payroll-read user=tim
T1 payroll-read user=tim through=04-30
T2 payroll-read user=nia through=04-10
E3 payroll-read user=bev dept=finance
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
USER=
GRANT=
OVERDUE=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Transfer budget→sales May 1. Grant ledger. Exception ends May 6 inclusive. Review May 6. Give retain or revoke.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
