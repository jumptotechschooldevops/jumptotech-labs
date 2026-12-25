#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-018 baseline — a synthetic phishing email, saved as a plain-text file
# with full headers, a spoofed display name, and a disguised link.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o student -g student -m 0755 /home/student/inbox
install -d -o student -g student -m 0755 /home/student/quarantine
install -d -o student -g student -m 0755 /home/student/analysis

cat > /home/student/inbox/reported-email.txt <<'EOF'
From: "JumpToTech Bank IT Support" <it-support@secure-jtt-verify.example>
Reply-To: it-support@secure-jtt-verify.example
To: employee@jumptotech.com
Subject: URGENT: Your account access will be suspended in 24 hours
Date: Fri, 20 Nov 2026 09:12:03 +0000

Dear Valued Employee,

Our security system has detected unusual activity on your JumpToTech Bank
account. To avoid immediate suspension of your access, you must verify your
identity within 24 hours.

Verify your account here (https://account-verify.evil-phish.example/login)

Failure to act within the stated time will result in permanent loss of
access and may require a visit to IT in person to restore your account.

Thank you for your prompt attention to this matter.

JumpToTech Bank IT Support Team
EOF
chown student:student /home/student/inbox/reported-email.txt
chmod 0644 /home/student/inbox/reported-email.txt

cat > /home/student/analysis/phishing-analysis.txt <<'EOF'
SENDER_DOMAIN=
LINK_DESTINATION_DOMAIN=
MAILBOXES=
EOF
chown student:student /home/student/analysis/phishing-analysis.txt
chmod 0644 /home/student/analysis/phishing-analysis.txt

# Fail provisioning before student access if the initial target is missing.
test -s /home/student/inbox/reported-email.txt
printf '%s\n' 'observed /home/student/inbox/reported-email.txt' > /opt/cyb-observed
chmod 0444 /opt/cyb-observed
