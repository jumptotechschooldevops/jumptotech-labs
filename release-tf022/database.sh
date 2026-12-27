#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
umask 077
export TMPDIR
TMPDIR=$(mktemp -d /tmp/tf022.XXXXXXXX)
unset PGSERVICE PGHOSTADDR PGOPTIONS PGPASSWORD PGPORT PGDATABASE
export PGHOST="$TMPDIR" PGUSER=fixture
initdb -D "$TMPDIR/data" --no-locale -E UTF8 --auth-local=trust --auth-host=reject -U fixture >/dev/null
pg_ctl -D "$TMPDIR/data" -l "$TMPDIR/log" -o "-c listen_addresses='' -c unix_socket_directories=$TMPDIR -c shared_buffers=24MB -c max_connections=10" -w start >/dev/null
trap 'pg_ctl -D "$TMPDIR/data" -m fast -w stop >/dev/null && rm -rf -- "$TMPDIR"' EXIT
old=0503267b0ea615e8ed63e2fa90dcb85280a2206f
git diff --exit-code "$old" HEAD -- services/progress
git archive "$old" services/progress/migrations | tar xf - -C "$TMPDIR"
TSX_DISABLE_CACHE=1 node --import tsx release-tf022/database.mjs
