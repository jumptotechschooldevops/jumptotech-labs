#!/usr/bin/env bash
# CYBER-RELEASE-001 — dry-run deployment/backup/rollback/monitoring checklist for the
# 60-lab cybersecurity track. Same safety contract as TF-070's
# release-dryrun-check.sh: never performs a production write. Read-only / syntax-check
# only. No Docker daemon restart, no new heavy stack brought up.

set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

pass() { printf '  PASS: %s\n' "$*"; }
warn() { printf '  WARN: %s\n' "$*"; }

echo "1/8 Production baseline (read-only)"
for f in docker-compose.production.yml docker-compose.yml; do
  [[ -f "$f" ]] && pass "$f present" || warn "$f missing"
done

echo "2/8 CYBER_INSTRUCTOR_DIR configuration (read-only)"
if grep -q "CYBER_INSTRUCTOR_DIR" docker-compose.yml 2>/dev/null; then
  pass "wired in dev stack (docker-compose.yml)"
else
  warn "not found in docker-compose.yml"
fi
if grep -q "CYBER_INSTRUCTOR_DIR" docker-compose.production.yml 2>/dev/null; then
  pass "wired in production stack"
else
  warn "NOT wired in docker-compose.production.yml — see docs/releases/release-checklist.md; CYBER_INSTRUCTOR_DIR must be set by the operator before any faculty review"
fi

echo "3/8 PagerDuty configuration (no real credentials touched)"
if [[ -f scripts/pagerduty-sink.ts ]]; then
  pass "pagerduty-sink.ts present (type-check against the repo's own tsconfig separately, e.g. via the existing test runner — not attempted here to avoid a network-dependent npx install)"
else
  warn "pagerduty-sink.ts not found"
fi
if [[ -f scripts/production-preflight.sh ]]; then
  bash -n scripts/production-preflight.sh && pass "production-preflight.sh syntax OK (not executed)"
fi

echo "4/8 Health checks (read-only)"
grep -n "healthcheck:" docker-compose.yml | head -5 || warn "no healthcheck blocks found"

echo "5/8 Backup integrity validation (syntax only, not run against real data)"
if [[ -f scripts/cyber-release/backup-cms.sh ]]; then
  bash -n scripts/cyber-release/backup-cms.sh && pass "cyber-release/backup-cms.sh syntax OK"
else
  warn "cyber-release/backup-cms.sh not found"
fi

echo "6/8 Restore rehearsal (syntax only)"
# run-exam-restore-local.sh and exam-fixture.ts were removed deliberately (see
# docs/cybersecurity-expansion/release-007-readiness-ru.md, "update 2026-12-30"):
# they imported the assignment-management subsystem (assignments.ts,
# assignmentExams.ts) that this clean diff intentionally excludes. Their
# absence is expected, not a gap — do not re-add them without porting that
# subsystem first. The 60-lab track's actual progress/grading backup and
# restore path is scripts/db-backup.sh / scripts/db-restore.sh, checked here.
if [[ -f scripts/cyber-release/run-exam-restore-local.sh ]]; then
  warn "run-exam-restore-local.sh is present but was expected removed on this candidate — confirm it was not reintroduced by mistake"
elif [[ -f scripts/db-backup.sh && -f scripts/db-restore.sh ]]; then
  bash -n scripts/db-backup.sh && bash -n scripts/db-restore.sh &&
    pass "db-backup.sh / db-restore.sh syntax OK — the current progress/grading backup-restore path (see scripts/cyber-release/run-local.sh: backup_restore())"
else
  warn "neither run-exam-restore-local.sh nor scripts/db-backup.sh + db-restore.sh were found"
fi

echo "7/8 Rollback — VALIDATION ONLY, no rollback performed"
warn "No automated rollback script exists for the cyber track specifically; it rolls back with the rest of the platform. Procedure: docs/releases/release-checklist.md row A-14 and the deploy runbook's §7.1/§7.2 it points to (docs/runbooks/private-beta-deployment.md) — manual, human-executed. As of the last platform audit, a rollback has never actually been run on a host; this check cannot prove that it works."

echo "8/8 Smoke test readiness (syntax only)"
if [[ -f scripts/private-beta-smoke.sh ]]; then
  bash -n scripts/private-beta-smoke.sh && pass "private-beta-smoke.sh syntax OK (generic platform smoke, covers cyber labs via fixture)"
fi

echo "Done. No production writes, no Docker daemon restart, no new heavy stack started."
