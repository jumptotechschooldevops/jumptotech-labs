#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-009 baseline — a webapp service account with an overly broad sudoers
# grant, and the access review notes explaining the one command it actually
# needs.
# ---------------------------------------------------------------------------
set -euo pipefail

id -u webapp >/dev/null 2>&1 || useradd -r -M -s /usr/sbin/nologin webapp

install -d -o root -g root -m 0755 /opt/audit/sudoers.d
cat > /opt/audit/sudoers.d/webapp <<'EOF'
webapp ALL=(ALL) NOPASSWD: ALL
EOF
chmod 0444 /opt/audit/sudoers.d/webapp

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/access-review-notes.txt <<'EOF'
JumpToTech Bank — Access Review — webapp service account

Finding: the webapp account's sudoers entry grants NOPASSWD: ALL — it can
run any command as any user with no password, including root shells,
package installation and account management. Nothing in webapp's actual job
requires any of that.

What webapp actually does: at the end of a deploy, it runs
"systemctl restart webapp.service" to pick up new code. That is the entire
need.

Remediation: restrict /opt/audit/sudoers.d/webapp so webapp may run, with no
password, only "/usr/bin/systemctl restart webapp.service" — nothing else.
EOF
chmod 0644 /opt/audit/access-review-notes.txt
