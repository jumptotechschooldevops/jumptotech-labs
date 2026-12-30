#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
L1 desk4 mia session=m1
L2 desk4 tao session=t2
A1 export desk4 session=t2 document=budget
A2 view desk4 session=m1 document=budget
K1 lock desk4 session=m1 before=A1
K2 logout desk4 session=t2 after=A1
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
ACCOUNT=
SESSION=
ALTERNATIVE=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Shared host. op session v1 locked. jo session v2 exported. Give session and account, without attributing intent.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
