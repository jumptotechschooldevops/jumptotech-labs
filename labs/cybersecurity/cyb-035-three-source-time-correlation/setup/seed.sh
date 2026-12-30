#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/case
cat > /home/student/case/events.txt <<'DATA'
V1 vpn 09:55Z user=lia ip=10.0.0.4
V2 vpn 09:55Z user=ben ip=10.0.0.5
H1 dhcp 10:56+01:00 ip=10.0.0.4 host=fin2 lease=09:50Z-10:05Z
H2 dhcp 10:56+01:00 ip=10.0.0.5 host=fin3 lease=09:50Z-10:05Z
S1 app 09:59Z host=fin2 export=restricted
S2 app 10:06Z host=fin3 export=public
DATA
cat > /home/student/case/report.txt <<'REPORT'
USER=
HOST=
MINUTES=
REPORT
: > /home/student/case/selection.txt
chmod 0444 /home/student/case/events.txt
chown student:student /home/student/case/report.txt /home/student/case/selection.txt
chmod 0644 /home/student/case/report.txt /home/student/case/selection.txt

cat > /home/student/case/transfer.txt <<'DATA'
Login 13:00Z IP=u. Lease u→p 13:55–14:04 UTC+1 then u→q. Export 13:02Z. Give valid host and elapsed minutes.
DATA
chmod 0644 /home/student/case/transfer.txt

cat >> /home/student/case/report.txt <<'FIELDS'
TRANSFER=
FIELDS
