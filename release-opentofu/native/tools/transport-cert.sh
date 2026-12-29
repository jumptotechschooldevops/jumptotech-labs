#!/bin/bash
# Validate the owner-pinned public recipient before building or sealing.
set -euo pipefail
umask 077
[[ $# == 1 && ${NATIVE_OCI_CERT_SHA256:-} =~ ^[a-f0-9]{64}$ ]]
der=$(mktemp)
trap 'rm -f -- "$der"' EXIT
printf '%s' "${NATIVE_OCI_CERT_DER_B64:?missing public transport certificate}" | base64 --decode > "$der"
printf '%s  %s\n' "$NATIVE_OCI_CERT_SHA256" "$der" | sha256sum -c --quiet -
openssl x509 -inform DER -in "$der" -checkend 86400 -noout
openssl x509 -inform DER -in "$der" -pubkey -noout |
    openssl rsa -pubin -text -noout 2>/dev/null |
    awk '/^Public-Key: \([0-9]+ bit\)$/ {n=$2; sub(/^\(/, "", n); valid=(n+0 >= 2048)} END {exit !valid}'
openssl x509 -inform DER -in "$der" -out "$1"
