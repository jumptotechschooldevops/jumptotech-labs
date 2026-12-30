#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-002 baseline — three fictional, closed incident briefs, one per triad
# element, plus a blank classification worksheet.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o student -g student -m 0755 /home/student/incidents
install -d -o student -g student -m 0755 /home/student/analysis

cat > /home/student/incidents/incident-1.txt <<'EOF'
Incident report — INC-2026-0441 (closed)

Summary: At 02:14 on a Saturday, ransomware encrypted every file on the
payment-processing server, including the application binaries and the local
transaction queue. No data was copied off the server and no file content was
altered beyond the encryption itself — forensics confirmed the attacker never
opened a network connection outbound. The service was completely unreachable
for six hours while the team restored from the previous night's backup.
Customers could not submit payments during the outage. No record was changed
and nothing was disclosed; the server simply could not be used.
EOF

cat > /home/student/incidents/incident-2.txt <<'EOF'
Incident report — INC-2026-0458 (closed)

Summary: An employee with legitimate read access to the customer database
exported a full copy to a USB drive and later posted it to a public forum.
The database service itself was never interrupted — it stayed online and
answered every query normally throughout. No row in the database was changed.
The problem was entirely that data meant to be seen only by authorised staff
became visible to the public.
EOF

cat > /home/student/incidents/incident-3.txt <<'EOF'
Incident report — INC-2026-0472 (closed)

Summary: A wire transfer instruction was intercepted while in transit between
JumpToTech Bank and a receiving bank. The attacker did not read or copy any
other data, and the transfer system itself never went down — it kept
processing other transfers without interruption. What happened is that the
amount field in this one instruction was silently altered from $4,200 to
$42,000 before it reached the receiving bank, and the change was only caught
because the receiving bank's own reconciliation flagged a mismatch.
EOF

cat > /home/student/analysis/cia-classification.txt <<'EOF'
INCIDENT_1=
INCIDENT_2=
INCIDENT_3=
EOF

chown -R student:student /home/student/incidents /home/student/analysis
find /home/student/incidents /home/student/analysis -type f -exec chmod 644 {} \;
