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
  warn "NOT wired in docker-compose.production.yml — see PRODUCTION-BLOCKERS.md item 3, requires an operator decision"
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
if [[ -f scripts/cyber-release/run-exam-restore-local.sh ]]; then
  bash -n scripts/cyber-release/run-exam-restore-local.sh && pass "run-exam-restore-local.sh syntax OK — isolated local DB only, see script header before running"
else
  warn "run-exam-restore-local.sh not found"
fi

echo "7/8 Rollback — VALIDATION ONLY, no rollback performed"
warn "No automated rollback script found specific to the cyber track; use the platform-wide ROLLBACK-RUNBOOK.md pattern (see TF-070 for the template) — manual, human-executed."

echo "8/8 Smoke test readiness (syntax only)"
if [[ -f scripts/private-beta-smoke.sh ]]; then
  bash -n scripts/private-beta-smoke.sh && pass "private-beta-smoke.sh syntax OK (generic platform smoke, covers cyber labs via fixture)"
fi

echo "Done. No production writes, no Docker daemon restart, no new heavy stack started."
