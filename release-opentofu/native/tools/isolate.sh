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
mkdir -p "$HOME/.config/docker"
echo '{"features":{"containerd-snapshotter":true}}' >"$HOME/.config/docker/daemon.json"
step rootless-start
# The system unit owns the cgroup. Docker must not delegate to a user manager.
/usr/bin/rootlesskit --state-dir="$DOCKERD_ROOTLESS_ROOTLESSKIT_STATE_DIR" --net=none --port-driver=none --copy-up=/etc --copy-up=/run --propagation=rslave dockerd --rootless --host="$DOCKER_HOST" --exec-opt native.cgroupdriver=cgroupfs --bridge=none --iptables=false --ip6tables=false --ip-forward=false --ip-masq=false >"$HOME/engine.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
step rootless-ready
ready=no
for _ in {1..60}; do
 if docker info >/dev/null 2>&1; then
  ready=yes
  break
 fi
 sleep 1
done
[[ $ready == yes ]]
step rootless-security
docker info --format '{{json .SecurityOptions}}' | grep -q rootless
step rootless-cgroup
[[ $(docker info --format '{{.CgroupDriver}}/{{.CgroupVersion}}') == none/2 ]]
step rootless-network
docker version --format '{{json .Server.Components}}' |
 jq -e 'any(.[]; .Name == "rootlesskit" and .Details.NetworkDriver == "none" and (.Details.PortDriver // "none") == "none")' >/dev/null
case "$1" in
 probe) bash ./probe.sh ;;
 build) bash ./run.sh ;;
 *) exit 64 ;;
esac
