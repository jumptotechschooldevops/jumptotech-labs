#!/usr/bin/env bash
# Local synthetic PostgreSQL only. No Docker, AWS, production host or data.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/../.." && pwd)
bin=${1:?pass the absolute PostgreSQL bin directory}
[[ $bin == /* && -x $bin/initdb && -x $bin/pg_ctl && -x $bin/psql ]]
fixture=$(mktemp -d /tmp/jtt-r014-restore.XXXXXX)
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSFILE PGPASSWORD PGDATABASE PGPORT
export PGHOST="$fixture" PGPORT=49314 PGUSER=jtt_fixture
"$bin/initdb" --no-sync --no-locale -D "$fixture/data" --auth-local=trust --auth-host=reject -U "$PGUSER"
"$bin/pg_ctl" -D "$fixture/data" -l "$fixture/postgres.log" \
  -o "-c listen_addresses='' -c port=$PGPORT -c unix_socket_directories=$fixture" -w start
trap '"$bin/pg_ctl" -D "$fixture/data" -m fast -w stop >/dev/null' EXIT
"$bin/createdb" jtt_before
"$bin/createdb" jtt_restored
for migration in "$root"/services/progress/migrations/*.sql; do
  "$bin/psql" -X -q -v ON_ERROR_STOP=1 -d jtt_before -f "$migration"
done
"$bin/psql" -X -q -v ON_ERROR_STOP=1 -d jtt_before <<'SQL'
INSERT INTO users (user_id, issuer, subject, role) VALUES
 ('00000000-0000-4000-8000-000000000001', 'https://issuer.invalid', 'fixture-student', 'STUDENT'),
 ('00000000-0000-4000-8000-000000000002', 'https://issuer.invalid', 'fixture-instructor', 'INSTRUCTOR');
INSERT INTO students (student_id, identity_source) VALUES ('fixture-student', 'oidc');
INSERT INTO lab_progress (student_id, lab_id, track, status, first_completed_at, first_attempt_at, updated_at)
 VALUES ('fixture-student', 'TF-001', 'terraform', 'COMPLETED', now(), now(), now());
INSERT INTO assignment_books (owner_id, book, recipients) VALUES
 ('00000000-0000-4000-8000-000000000002', '{"fixture":{"score":91}}', ARRAY['fixture-student']);
SQL
"$bin/pg_dump" -Fc -d jtt_before -f "$fixture/synthetic.dump"
"$bin/pg_restore" --list "$fixture/synthetic.dump" >"$fixture/archive-list.txt"
"$bin/pg_restore" --single-transaction --exit-on-error -d jtt_restored "$fixture/synthetic.dump"
for table in users lab_progress assignment_books; do
  for db in jtt_before jtt_restored; do
    "$bin/psql" -XqAt -v ON_ERROR_STOP=1 -d "$db" \
      -c "SELECT encode(sha256(convert_to(to_jsonb(r)::text, 'UTF8')), 'hex') FROM public.$table AS r ORDER BY 1" \
      >"$fixture/$db.$table"
    test -s "$fixture/$db.$table"
  done
  cmp "$fixture/jtt_before.$table" "$fixture/jtt_restored.$table"
done
printf 'PASS: synthetic roles, completed progress and assigned grade restored. Evidence: %s\n' "$fixture"
