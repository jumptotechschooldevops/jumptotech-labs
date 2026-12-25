#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
I1 10:05 asset=oak public=yes
I2 10:06 asset=elm public=yes
T1 10:15 asset=oak block=success
T2 10:16 asset=elm block=success
V1 10:20 asset=oak effective=private
V2 10:21 asset=elm effective=public
A1 10:22 asset=elm anonymous=200 bytes=45
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
ASSET=
RECEIPT=
MINUTES=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
Receipt 09:55. Public read 10:08. Give minutes and reopen or close.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
