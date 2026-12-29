#!/bin/bash
set -euo pipefail
test "$(id -u)" -eq 0
test "$(uname -sm)" = "Linux x86_64"
printf '%s\n' '998cfa3ea02c1b9bbdd45202a60e0cb8d005659e5c41d96415cd816fc84cbb85  tools/rootlesskit' | sha256sum -c
# Keep Ubuntu's AppArmor attachment path and divert the package-owned binary.
dpkg-divert --local --rename --add /usr/bin/rootlesskit
install -o root -g root -m 0755 tools/rootlesskit /usr/bin/rootlesskit
test "$(/usr/bin/rootlesskit --version)" = 'rootlesskit version 2.3.5'
# Rootless dockerd cannot install host AppArmor policy itself.
printf '%s\n' \
 '7b181075114b8bf2b506772b56207c0a244f1c87d08f59fcbd2790e419088516  tools/docker-default.apparmor' \
 '32b6030d1242c824625fda5a6a0dc200eb9764ba1cf5e2d6e54738b5598de406  tools/build-worker.apparmor' | sha256sum -c
/usr/sbin/apparmor_parser -Kr tools/docker-default.apparmor
grep -Fx 'docker-default (enforce)' /sys/kernel/security/apparmor/profiles
# An explicit profile lets rootless Docker start containers without trying to
# reload docker-default through the host's privileged policy management API.
profile=$(mktemp)
trap 'rm -f -- "$profile"' EXIT
sed 's/docker-default/tf055-build/g' tools/docker-default.apparmor >"$profile"
/usr/sbin/apparmor_parser -Kr "$profile"
grep -Fx 'tf055-build (enforce)' /sys/kernel/security/apparmor/profiles
/usr/sbin/apparmor_parser -Kr tools/build-worker.apparmor
grep -Fx 'tf055-worker (enforce)' /sys/kernel/security/apparmor/profiles
