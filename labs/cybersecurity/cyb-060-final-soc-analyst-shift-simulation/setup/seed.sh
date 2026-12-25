#!/bin/bash
set -euo pipefail
install -d -m 0755 /home/student/desk/
cd /home/student/desk/
cat > brief.txt <<'DATA'
North Quay Cooperative runs payroll for regional ferries. You are the outgoing Tier 1 analyst at 18:00 UTC. Payday is tomorrow. Payroll exports contain restricted employee records. Devices can be shared. All times are UTC on the same day.
A confirmed unauthorized restricted export is P1. Page incident-command immediately and include privacy. A credible unconfirmed lead is P2 for identity-ops. Routine authorized activity can close with a matching scope and time. A blocked request alone cannot establish access.
Never contact external parties. Propose actions to authorized owners. For P1 schedule the next update 15 minutes after the first confirmed transfer. Unresolved work must have an owner. Preserve exact record identifiers.
DATA
chmod 0444 brief.txt
cat > alerts.log <<'DATA'
Q1 17:43 high volume object reads on backup01
Q2 17:46 suspicious payroll export on pay4
Q3 17:48 repeated failed logins for lin
Q4 17:51 bulk training messages from education
Q5 17:54 blocked public read on payroll
DATA
chmod 0444 alerts.log
cat > auth.log <<'DATA'
L1 17:39 backup01 account=batch session=b7 success
L2 17:40 pay4 account=ian session=i9 success
L3 17:42 pay4 account=ren session=r4 success
L4 17:44 pay4 account=ian session=i9 locked
L5 17:45 desk2 account=lin failure count=9
L6 17:54 pay4 account=ren session=r4 active
DATA
chmod 0444 auth.log
cat > endpoint.log <<'DATA'
E1 17:43 backup01 session=b7 job=archive pid=51
E2 17:43 pay4 session=i9 action=view file=roster
E3 17:45 pay4 session=r4 action=stage file=wages.csv pid=51
E4 17:46 pay4 pid=51 action=upload request=u84
E5 17:47 desk2 action=screen-lock
DATA
chmod 0444 endpoint.log
cat > cloud.log <<'DATA'
C1 17:44 request=b90 host=backup01 target=vault object=archive status=success bytes=99000
C2 17:46 request=u84 target=outside object=wages.csv status=denied bytes=0
C3 17:47 request=u84 target=outside object=wages.csv status=success bytes=6400
C4 17:49 request=u84 target=outside object=wages.csv status=success bytes=1600
C5 17:54 request=z12 target=payroll principal=public status=denied bytes=0
Each successful event is a distinct transfer chunk.
DATA
chmod 0444 cloud.log
cat > changes.log <<'DATA'
T1 17:30-18:00 backup01 archive to vault approved
T2 17:50-17:55 education bulk training approved
T3 17:30-17:59 pay4 roster views only approved
T4 17:00-17:30 payroll export to internal only approved
No other changes approved. No device or session containment recorded by 18:00.
DATA
chmod 0444 changes.log
cat > incident.txt <<'DATA'
ALERT=
SEVERITY=
ACCOUNT=
HOST=
SESSION=
REQUEST=
BYTES=
DATA
chown student:student incident.txt
chmod 0644 incident.txt
cat > handover.txt <<'DATA'
OWNER=
UPDATE=
FOLLOWUP=
ROUTINE=
DATA
chown student:student handover.txt
chmod 0644 handover.txt
