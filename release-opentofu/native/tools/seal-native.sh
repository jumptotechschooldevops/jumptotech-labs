#!/bin/bash
# Called in the offline worker. Only encrypted release files leave its work area.
set -euo pipefail
umask 077
[[ $# == 2 ]]
work=$1
cert=$2
contents=(standard.tar tf014.tar)
for profile in standard tf014; do
    for target in image providers; do
        for ext in json cdx.json rescan.json; do
            contents+=("proof/$profile/$target.$ext")
        done
    done
done
cd "$work"
bytes=0
for item in "${contents[@]}"; do
    [[ -f $item && ! -L $item ]]
    bytes=$((bytes + $(stat -c %s -- "$item")))
done
# Reserve space for tar, CMS and the GitHub ZIP wrapper.
((bytes <= 239900000))
tar -cf - -- "${contents[@]}" |
    openssl cms -encrypt -binary -stream -outform DER -out native.cms \
        -aes-256-gcm -recip "$cert" -keyopt rsa_padding_mode:oaep -keyopt rsa_oaep_md:sha256
[[ -s native.cms && $(stat -c %s native.cms) -le 240000000 ]]
