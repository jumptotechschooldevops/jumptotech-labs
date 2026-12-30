#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-007 baseline — an sshd_config with four known-risky defaults, and the
# pentest report describing them. This lab grades the config file itself; it
# does not require a running sshd.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -o root -g root -m 0755 /etc/ssh

cat > /etc/ssh/sshd_config <<'EOF'
# JumpToTech Bank — jump host sshd configuration

Port 22
Protocol 2

PermitRootLogin yes
PasswordAuthentication yes
PermitEmptyPasswords yes
X11Forwarding yes

ChallengeResponseAuthentication no
UsePAM yes
Subsystem sftp /usr/lib/openssh/sftp-server
EOF
chmod 0644 /etc/ssh/sshd_config

install -d -o root -g root -m 0755 /opt/audit
cat > /opt/audit/pentest-findings.txt <<'EOF'
JumpToTech Bank — Jump Host Penetration Test — Findings Summary

1. PermitRootLogin is enabled. Root login over SSH removes the audit trail
   that per-user accounts plus sudo would otherwise give an investigator.

2. PasswordAuthentication is enabled. Passwords are guessable and phishable
   in a way that SSH key pairs are not; a jump host should accept keys only.

3. X11Forwarding is enabled. This jump host runs no graphical applications,
   so the feature is unused attack surface with no operational value here.

4. PermitEmptyPasswords is enabled. An account with no password set would be
   reachable over the network with no credential required at all.

Remediation: set all four directives to their secure value in
/etc/ssh/sshd_config.
EOF
chmod 0644 /opt/audit/pentest-findings.txt
