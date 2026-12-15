import os
import subprocess
import tempfile
from pathlib import Path

source = Path(__file__).resolve().parent / "restore-validate-s3.sh"

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    scripts = root / "scripts"
    mocks = root / "bin"
    scripts.mkdir()
    mocks.mkdir()

    (scripts / source.name).write_text(source.read_text())

    (scripts / "db-lib.sh").write_text("""
jtt_log() { echo "$*"; }
jtt_die() { echo "$*" >&2; exit 1; }
jtt_require_command() { command -v "$1" >/dev/null; }
jtt_sha256_file() { shasum -a 256 "$1" | cut -d' ' -f1; }
""")

    def executable(path, content):
        path.write_text(content)
        path.chmod(0o700)

    executable(mocks / "aws", """#!/bin/bash
set -eu
if [ "$1" = s3api ]; then
  if [ "$CASE" = empty ]; then
    echo '{"Contents":[]}'
  else
    echo '{"Contents":[
      {"Key":"postgres/old.dump","LastModified":"2026-12-14T01:00:00Z"},
      {"Key":"postgres/new.dump","LastModified":"2026-12-15T01:00:00Z"},
      {"Key":"postgres/new.dump.sha256","LastModified":"2026-12-15T01:00:01Z"}
    ]}'
  fi
elif [ "$1" = s3 ] && [ "$2" = cp ]; then
  echo "$3" >> "$TEST_LOG"
  case "$3" in
    */new.dump)
      printf 'test archive' > "$4" ;;
    */new.dump.sha256)
      if [ "$CASE" = corrupt ]; then
        echo invalid > "$4"
      else
        printf 'test archive' | shasum -a 256 > "$4"
      fi ;;
    *) exit 99 ;;
  esac
else
  exit 99
fi
""")

    executable(mocks / "docker", """#!/bin/bash
set -eu
case "$1" in
  create)
    echo "docker-create" >> "$TEST_LOG"
    [ "$CASE" != create_failure ] || exit 1
    echo abc123 ;;
  start)
    echo "docker-start" >> "$TEST_LOG"
    [ "$2" = abc123 ]
    [ "$CASE" != launch_failure ] || exit 1 ;;
  rm)
    echo "cleanup:$*" >> "$TEST_LOG"
    [ "$CASE" != cleanup_failure ] || exit 1 ;;
  *) exit 99 ;;
esac
""")

    executable(scripts / "db-restore.sh", """#!/bin/bash
set -eu
[ "$JTT_DB_CONTAINER" = abc123 ]
[ "$1" = --into ]
[ "$2" = s3_recovery_check ]
echo "full-restore" >> "$TEST_LOG"
[ "$CASE" != restore_failure ]
""")

    cases = [
        ("success", True, True, True, True),
        ("empty", False, False, False, False),
        ("corrupt", False, False, False, False),
        ("create_failure", False, True, False, False),
        ("launch_failure", False, True, False, True),
        ("restore_failure", False, True, True, True),
        ("cleanup_failure", False, True, True, True),
    ]

    for case, success, launched, restored, cleaned in cases:
        log = root / f"{case}.log"
        log.touch()

        env = dict(os.environ)
        env.update(
            PATH=f"{mocks}:{env['PATH']}",
            BACKUP_S3_BUCKET="mock-bucket",
            BACKUP_S3_PREFIX="postgres",
            CASE=case,
            TEST_LOG=str(log),
        )

        result = subprocess.run(
            ["bash", str(scripts / source.name)],
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
        )

        trace = log.read_text()

        checks = {
            "exit_code": (result.returncode == 0) == success,
            "docker_launch": ("docker-create" in trace) == launched,
            "full_restore": ("full-restore" in trace) == restored,
            "cleanup": ("cleanup:rm -fv abc123" in trace) == cleaned,
            "archive_selection": "/old.dump" not in trace,
            "docker_start": ("docker-start" in trace) == (
                launched and case != "create_failure"
            ),
            "pass_message": ("RESULT: PASS" in result.stdout) == success,
        }

        for name, passed in checks.items():
            if not passed:
                print("TRACE:", trace)
                print("STDOUT:", result.stdout)
                print("STDERR:", result.stderr)
                raise AssertionError(f"{case}: {name}")

        print(f"PASS: {case}")

print("RESULT: 7/7 S3 restore regression scenarios passed")
