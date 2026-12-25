#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > records.txt <<'DATA'
T1 approved updater host=w1 parent=agent
P1 w1 pid=21 name=agent
P2 w1 pid=42 ppid=21 name=updater
P3 w2 pid=21 name=editor
P4 w2 pid=42 ppid=21 name=updater
F1 w1 pid=42 write=cache
F2 w2 pid=42 write=restricted
DATA
chmod 0444 records.txt
cat > selection.txt <<'DATA'

DATA
chown student:student selection.txt
chmod 0644 selection.txt
cat > decision.txt <<'DATA'
HOST=
PARENT=
EVENT=
DATA
chown student:student decision.txt
chmod 0644 decision.txt

cat > /home/student/desk/transfer.txt <<'DATA'
On host a PID 3 starts 4. On b PID 3 starts 5. The alert concerns b PID 5. Give host and parent PID.
DATA
chmod 0644 /home/student/desk/transfer.txt

cat >> /home/student/desk/decision.txt <<'FIELDS'
TRANSFER=
FIELDS
