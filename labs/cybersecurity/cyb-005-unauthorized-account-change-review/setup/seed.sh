#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-005 baseline — an approved account list, and a rogue UID-0 account on
# the live host that is not on it. The account starts unlocked (a normal
# password hash, no "!" prefix) so locking it is a real action, not a no-op.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/baseline-accounts.txt <<'EOF'
root
student
svc-backup
svc-monitor
EOF
chmod 0644 /opt/audit/baseline-accounts.txt

# Two approved service accounts that already match the baseline.
id -u svc-backup >/dev/null 2>&1 || useradd -r -M -s /usr/sbin/nologin svc-backup
id -u svc-monitor >/dev/null 2>&1 || useradd -r -M -s /usr/sbin/nologin svc-monitor

# The rogue account: not on the baseline, UID 0 (root-equivalent), unlocked.
if ! id -u sync-agent >/dev/null 2>&1; then
  useradd -o -u 0 -g 0 -M -s /bin/bash sync-agent
  usermod -p 'JumpToTechPlaceholderHash1234' sync-agent
fi

install -d -o student -g student -m 0755 /home/student/findings
cat > /home/student/findings/account-review.txt <<'EOF'
ROGUE_ACCOUNT=
EOF
chown student:student /home/student/findings/account-review.txt
chmod 0644 /home/student/findings/account-review.txt
