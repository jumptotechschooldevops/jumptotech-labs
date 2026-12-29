#!/bin/bash
set -euo pipefail
umask 077
cd /var/tmp/tf024
source ./preflight.sh
check_isolation
step rootless-config
export HOME=/home/tfbuild XDG_RUNTIME_DIR=/run/tf024
export DOCKER_HOST="unix://$XDG_RUNTIME_DIR/docker.sock"
export DOCKERD_ROOTLESS_ROOTLESSKIT_STATE_DIR="$XDG_RUNTIME_DIR/kit"
step rootless-runtime-directory
[[ -d $XDG_RUNTIME_DIR && -O $XDG_RUNTIME_DIR && -w $XDG_RUNTIME_DIR ]]
[[ $(stat -c %a "$XDG_RUNTIME_DIR") == 700 && ! -e $XDG_RUNTIME_DIR/docker.sock && ! -L $XDG_RUNTIME_DIR/docker.sock ]]
for tool in dockerd docker newuidmap newgidmap timeout; do
 command -v "$tool" >/dev/null || { step "rootless-missing-$tool"; exit 1; }
done
mkdir -p "$HOME/.config/docker"
config="$HOME/.config/docker/daemon.json"
echo '{"features":{"containerd-snapshotter":true}}' >"$config"
daemon_args=(--config-file "$config" --rootless --host="$DOCKER_HOST"
 --exec-opt native.cgroupdriver=cgroupfs --bridge=none --iptables=false
 --ip6tables=false --ip-forward=false --ip-masq=false)
if ! dockerd --validate "${daemon_args[@]}" >"$HOME/engine.log" 2>&1; then
 step rootless-daemon-invalid-config
 rootless_diagnostics "$HOME/engine.log"
 exit 1
fi
step rootless-start
# The system unit owns the cgroup. Docker must not delegate to a user manager.
worker_mount_namespace=$(readlink /proc/self/ns/mnt)
/usr/bin/rootlesskit --state-dir="$DOCKERD_ROOTLESS_ROOTLESSKIT_STATE_DIR" --net=none --port-driver=none --copy-up=/etc --copy-up=/run --propagation=rslave \
 bash -euc '
  worker_mount_namespace=$1
  shift
  # Docker plugins and containerd shim sockets need private directories.
  # Copy-up may link those paths to the masked or read-only host directories.
  child_mount_namespace=$(readlink /proc/self/ns/mnt)
  if [[ $EUID != 0 || -z $child_mount_namespace || $child_mount_namespace == "$worker_mount_namespace" ]]; then
   printf "%s\n" "rootless plugin directory: invalid child mount namespace" >&2
   exit 1
  fi
  if [[ $(stat -f -c %T /run) != tmpfs ]]; then
   printf "%s\n" "rootless plugin directory: invalid /run filesystem" >&2
   exit 1
  fi
  for runtime_dir in /run/docker /run/containerd; do
   if [[ -L $runtime_dir ]]; then
    unlink -- "$runtime_dir"
   fi
   mkdir -m 0700 -- "$runtime_dir"
  done
  exec dockerd "$@"
 ' _ "$worker_mount_namespace" "${daemon_args[@]}" >"$HOME/engine.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
step rootless-ready
ready=no
docker_status=0
socket_status=missing
: >"$XDG_RUNTIME_DIR/docker-info.log"
for _ in {1..60}; do
 if [[ -S $XDG_RUNTIME_DIR/docker.sock && -O $XDG_RUNTIME_DIR/docker.sock ]]; then
  socket_status=present
  if timeout 2s docker info >"$XDG_RUNTIME_DIR/docker-info.log" 2>&1; then
   ready=yes
   break
  else
   docker_status=$?
  fi
 fi
 kill -0 "$pid" 2>/dev/null || break
 sleep 1
done
if [[ $ready != yes ]]; then
 step "rootless-socket-$socket_status"
 [[ $socket_status != present ]] || step "rootless-docker-info-exit-$docker_status"
 if kill -0 "$pid" 2>/dev/null; then
  step rootless-daemon-still-running
 else
  daemon_status=0
  wait "$pid" || daemon_status=$?
  step "rootless-daemon-exit-$daemon_status"
 fi
 rootless_diagnostics "$HOME/engine.log" "$XDG_RUNTIME_DIR/docker-info.log"
 exit 1
fi
step rootless-security
docker info --format '{{json .SecurityOptions}}' | grep -q rootless
step rootless-cgroup
[[ $(docker info --format '{{.CgroupDriver}}/{{.CgroupVersion}}') == none/2 ]]
step rootless-network
docker version --format '{{json .Server.Components}}' |
 jq -e 'any(.[]; .Name == "rootlesskit" and .Details.NetworkDriver == "none" and (.Details.PortDriver // "none") == "none")' >/dev/null
case "$1" in
 probe) bash ./probe.sh ;;
 build) shift; bash ./run.sh "$@" ;;
 *) exit 64 ;;
esac
