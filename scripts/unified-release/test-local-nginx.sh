#!/usr/bin/env bash
# Validate the production TLS configuration with an isolated synthetic key.
set -euo pipefail
root=${1:?checkout}
image=${2:?local web image ID}
tls=${3:?synthetic TLS directory}
name=${4:?unique test container name}
[[ $name =~ ^jtt-r01[67]-nginx-[a-f0-9]{10}$ ]]
[[ $image =~ ^sha256:[a-f0-9]{64}$ ]]
[[ -f $tls/privkey.pem && ! -L $tls/privkey.pem && -O $tls/privkey.pem ]]
[[ -f $tls/fullchain.pem && ! -L $tls/fullchain.pem ]]
[[ $(stat -f %Lp "$tls/privkey.pem") == 600 ]]
docker run --pull=never --name "$name" --network none \
  --mount "type=bind,source=$root/infrastructure/docker/nginx/web-tls.conf,target=/etc/nginx/conf.d/default.conf,readonly" \
  --mount "type=bind,source=$tls,target=/r016-synthetic-tls,readonly" \
  --tmpfs /etc/nginx/tls:rw,noexec,nosuid,nodev,mode=0700 \
  -e WEB_TLS=required -e PUBLIC_ORIGIN=https://r016.invalid --entrypoint /bin/sh "$image" -euc '
    test "$(id -u)" -eq 0
    umask 077
    cp /r016-synthetic-tls/privkey.pem /etc/nginx/tls/privkey.pem
    cp /r016-synthetic-tls/fullchain.pem /etc/nginx/tls/fullchain.pem
    chmod 0600 /etc/nginx/tls/privkey.pem
    chmod 0644 /etc/nginx/tls/fullchain.pem
    test "$(stat -Lc "%a:%u:%g" /etc/nginx/tls/privkey.pem)" = "600:0:0"
    stat -Lc "Synthetic TLS key inside container: mode %a uid %u gid %g" /etc/nginx/tls/privkey.pem
    exec /docker-entrypoint.sh nginx -t
  '
