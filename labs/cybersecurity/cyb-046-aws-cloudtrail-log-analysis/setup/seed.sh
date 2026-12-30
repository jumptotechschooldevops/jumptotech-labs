#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
T1 {"eventName":"AssumeRole","user":"ava","session":"ops7"}
T2 {"eventName":"AssumeRole","user":"ben","session":"ops8"}
T3 {"eventName":"PutBucketPolicy","session":"ops7","bucket":"maps","errorCode":"AccessDenied"}
T4 {"eventName":"GetBucketPolicy","session":"ops8","bucket":"maps"}
T5 {"eventName":"PutBucketPolicy","session":"ops8","bucket":"maps"}
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
USER=
SESSION=
BUCKET=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
B1 sam assumes s9, B2 ray assumes s8. B3 s9 write denied, B4 s8 write succeeds. Give actor and write ID.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
