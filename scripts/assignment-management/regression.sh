#!/bin/bash
set -eu
if [[ "${ASSIGN_TEST_CLEAN:-}" != yes ]]; then
 exec env -i PATH="$PATH" HOME="$HOME" USER="$USER" ASSIGN_TEST_CLEAN=yes /bin/bash "$0"
fi
cd "$(dirname "$0")/../.."
umask 077
dir=$(mktemp -d /private/tmp/jtt-assign-tests.XXXXXXXX)
echo "$dir"
export LC_ALL=C
openssl rand -hex 32 > "$dir/pw"
initdb -D "$dir/db" -U assignment_test --auth=scram-sha-256 --pwfile="$dir/pw" --encoding=UTF8 --locale=C >/dev/null
pg_ctl -D "$dir/db" -l "$dir/postgres.log" -o "-h 127.0.0.1 -p 45916 -k $dir" -w start
trap 'pg_ctl -D "$dir/db" -m fast -w stop' EXIT
export TEST_DATABASE_URL="postgres://assignment_test:$(cat "$dir/pw")@127.0.0.1:45916/postgres" RUN_DB_TESTS=1
status=0
run_suite(){
 local name="$1"
 shift
 "$@" > "$dir/$name.log" 2>&1 || status=1
 tail -7 "$dir/$name.log"
}
run_suite progress npm test -w services/progress -- --maxWorkers=1
run_suite api npm test -w apps/api -- assignments certification authorization.test authentication.test progress-api.test progress-persistence-integration session-events-persistence-integration session-guard-store-failure student-session-resume --maxWorkers=1
unset TEST_DATABASE_URL RUN_DB_TESTS
run_suite guard npm test -w services/progress -- host-execution-guard
run_suite web npm test -w apps/web -- --maxWorkers=2
run_suite build npm run build -w apps/web
exit "$status"
