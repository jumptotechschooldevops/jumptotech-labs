# Shared read-only checks for the disposable offline service.
step() {
 printf 'tf024-step-%s\n' "$1" >&2
}

rootless_diagnostics() {
 python3 - "$@" <<'PY'
from pathlib import Path
import re
import sys

for name in sys.argv[1:]:
    path = Path(name)
    with path.open("rb") as log:
        log.seek(max(0, path.stat().st_size - 24576))
        lines = log.read(24576).decode(errors="replace").splitlines()
    for line in lines[-20:]:
        line = re.sub(r"\x1b\[[\d;]*[ -/]*[@-~]", "", line)
        if not re.search(r"\b(error|fatal|failed|denied|invalid|cannot|unknown|unable|permission|refused|no such|not found|not executable)\b", line, re.I):
            continue
        if re.search(r"authorization|bearer|credential|token|passwd|password|secret|private.key|[?&]X-Amz-", line, re.I):
            line = "[redacted]"
        else:
            line = re.sub(r"(?:https?|ssh)://\S+|(?:AKIA|ASIA)[A-Z0-9]{16}", "[redacted]", line)
            line = re.sub(r"/home/(?!tfbuild(?:/|\b))[^/\s\"']+", "/home/[redacted]", line)
        line = re.sub(r"[^ -~]", " ", line)
        print(f"tf024-daemon-diag {path.name}: {line[:400]}", file=sys.stderr)
PY
}

socket_blocked() {
 python3 - "$1" <<'PY'
import errno
import socket
import sys

with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
    client.settimeout(1)
    try:
        client.connect(sys.argv[1])
    except OSError as exc:
        if exc.errno in (errno.ENOENT, errno.EACCES, errno.EPERM, errno.ECONNREFUSED):
            sys.exit(0)
        sys.exit(2)
sys.exit(1)
PY
}

check_isolation() {
 step unprivileged-user
 [[ $EUID != 0 && $(id -gn) == tfbuild ]]
 step loopback-only
 [[ $(ls /sys/class/net) == lo ]]
 step host-docker-socket
 socket_blocked /run/docker.sock
 step host-systemd-socket
 socket_blocked /run/systemd/private
 step host-dbus-socket
 socket_blocked /run/dbus/system_bus_socket
 step host-containerd-socket
 socket_blocked /run/containerd/containerd.sock
 step readonly-etc
 [[ ! -w /etc ]]
 step readonly-sysctl
 grep -Fxq 'tf055-worker (enforce)' /proc/self/attr/current
 [[ -r /proc/stat && -r /proc/sys/net/ipv4/ip_forward ]]
 if (exec 2>/dev/null; exec 3<>/proc/sys/net/ipv4/ip_forward); then return 1; fi
 step readonly-sys
 [[ ! -w /sys ]]
 local routes
 step ipv4-routes
 routes=$(ip route show)
 [[ -z $routes ]]
 step ipv6-default-route
 routes=$(ip -6 route show default)
 [[ -z $routes ]]
 step imds-route
 if ip route get 169.254.169.254 >/dev/null 2>&1; then return 1; fi
}

check_driver() {
 local report command_rc=0 parsed_rc=0
 report=$(mktemp -d) || return 1
 LC_ALL=C docker buildx inspect default >"$report/stdout" 2>"$report/stderr" || command_rc=$?
 LC_ALL=C awk '
   FILENAME == ARGV[1] && $1 == "Driver:" && NF == 2 {count++; driver=$2}
   tolower($1) == "error:" {failed=1}
   END {exit !(count == 1 && driver == "docker" && !failed)}' "$report/stdout" "$report/stderr" || parsed_rc=$?
 if ((command_rc != 0 || parsed_rc != 0)); then
  step "buildx-inspect-exit-$command_rc-driver-check-$parsed_rc"
  driver_diagnostics "$report" "$command_rc" "$parsed_rc" || true
 fi
 /bin/rm -r -- "$report"
 ((command_rc == 0 && parsed_rc == 0))
}

driver_diagnostics() {
 python3 - "$1" "$2" "$3" <<'PY'
from pathlib import Path
import re
import sys

report = Path(sys.argv[1])
print(f"tf024-driver-diag exit={sys.argv[2]} check={sys.argv[3]}", file=sys.stderr)
for stream in ("stdout", "stderr"):
    with (report / stream).open("rb") as raw:
        text = raw.read(8192).decode(errors="replace")
    text = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", text)
    for row in text.splitlines()[:16]:
        if re.search(r"authorization|bearer|token|password|secret|private key|[?&]X-Amz-", row, re.I):
            row = "[redacted]"
        row = re.sub(r"(?:AKIA|ASIA)[A-Z0-9]{16}", "[redacted]", row)
        row = re.sub(r"[^ -~]", " ", row)
        print(f"tf024-driver-diag {stream}: {row[:400]}", file=sys.stderr)
PY
}

check_snapshotter() {
 docker info --format '{{json .DriverStatus}}' | grep -F io.containerd.snapshotter
}
