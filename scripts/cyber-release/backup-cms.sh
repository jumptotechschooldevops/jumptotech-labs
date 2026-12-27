#!/usr/bin/env bash
# Authenticated encryption of a PostgreSQL archive. Unlock secrets enter on stdin.
set -euo pipefail
umask 077

openssl_bin=${OPENSSL_BIN:-openssl}
case "${1:-}:$#" in
  seal:4) output=$4 ;;
  open:5) output=$5 ;;
  *)
    printf '%s\n' 'Usage: backup-cms.sh seal ARCHIVE CERT OUTPUT | open CMS CERT KEY OUTPUT' >&2
    exit 2 ;;
esac
[[ ! -e "$output" && ! -L "$output" ]] || { echo 'Output already exists.' >&2; exit 1; }
tmp=$(mktemp "$(dirname "$output")/.cyber-cms.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT

case "$1" in
  seal)
    "$openssl_bin" cms -encrypt -binary -aes-256-gcm -in "$2" -outform DER \
      -recip "$3" -keyopt rsa_padding_mode:oaep -keyopt rsa_oaep_md:sha256 \
      -keyopt rsa_mgf1_md:sha256 -out "$tmp"
    ;;
  open)
    "$openssl_bin" cms -decrypt -binary -inform DER -in "$2" -recip "$3" \
      -inkey "$4" -passin stdin -out "$tmp"
    ;;
esac
# Publish only after successful authentication; never overwrite another file.
ln -- "$tmp" "$output"
