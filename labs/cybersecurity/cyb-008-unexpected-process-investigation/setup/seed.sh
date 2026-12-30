#!/bin/bash
# ---------------------------------------------------------------------------
# CYB-008 baseline — a harmless bash loop, named and placed to look like a
# cryptominer hiding in a dot-directory, started detached so it keeps
# running for the lifetime of the session until the student kills it.
# ---------------------------------------------------------------------------
set -euo pipefail

install -d -m 0700 /tmp/.hidden

cat > /tmp/.hidden/xmrig <<'EOF'
#!/bin/bash
# Synthetic stand-in for this lab only. Does nothing but idle.
while true; do sleep 60; done
EOF
chmod 0755 /tmp/.hidden/xmrig

nohup /tmp/.hidden/xmrig --url=pool.evil-mining.example:3333 --donate-level=1 \
  >/tmp/.hidden/.run.log 2>&1 < /dev/null &
seed_pid=$!
disown

install -d -o student -g student -m 0755 /home/student/findings
cat > /home/student/findings/process-review.txt <<'EOF'
MALICIOUS_PROCESS_PATH=
EOF
chown student:student /home/student/findings/process-review.txt
chmod 0644 /home/student/findings/process-review.txt

# Fail provisioning before student access if the initial target is missing.
kill -0 "$seed_pid"
ps -p "$seed_pid" -o args= | grep -Fq -- /tmp/.hidden/xmrig
printf '%s\n' 'observed /tmp/.hidden/xmrig' > /opt/cyb-observed
chmod 0444 /opt/cyb-observed
