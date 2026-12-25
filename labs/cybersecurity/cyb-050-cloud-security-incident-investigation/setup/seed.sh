#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
J1 backup approved session=b1 target=vault
L1 role session=c9 actor=dev
L2 role session=b1 actor=batch
O1 read session=b1 object=full request=q1
O2 read session=c9 object=staff request=q2
N1 transfer request=q1 target=vault bytes=9000
N2 transfer request=q2 target=outside bytes=750
N3 transfer request=q2 target=outside bytes=250
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
ACTOR=
REQUEST=
BYTES=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Request r3 transfers 12 and 18 bytes externally. Approved r4 transfers 200 internally. Give external request and bytes.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
