#!/usr/bin/env bash
# CYBER-RELEASE-001: closed student acceptance smoke test.
#
# Unlike scripts/private-beta-smoke.sh (explicitly read-only, "never signs
# in"), this script actually exercises the real student path end to end for
# a small, closed sample of cybersecurity labs, using a synthetic dev-mode
# identity only. It is the formalized version of the pilot run that produced
# checkpoints/cyb-mechanical-solve-checkpoint.json (all 60 labs, 2026-12-29).
#
# Safety model:
#   - Synthetic student only (DEV_STUDENT_HEADER_ENABLED / x-dev-student-id),
#     never a real account.
#   - Runs against whatever stack is already up at $API_BASE (default
#     127.0.0.1:4000) — this script does NOT start, stop, or restart any
#     stack itself. Point it at a dedicated non-production compose project.
#   - Every session it creates is ended via the real DELETE API before the
#     script exits, success or failure (trap).
#   - Default sample is small and closed (5 labs spanning automatic/hybrid/
#     instructor_review grading modes) — this is an acceptance smoke test,
#     not a repeat of the full 60-lab sweep already recorded in the
#     checkpoint.
#
# Usage:
#   API_BASE=http://127.0.0.1:4000 scripts/cyber-closed-student-smoke.sh
#   scripts/cyber-closed-student-smoke.sh cyb-001-identify-security-risks cyb-012-firewall-policy-review

set -uo pipefail
cd "$(dirname "$0")/.."

API_BASE=${API_BASE:-http://127.0.0.1:4000}
HDR="x-dev-student-id: smoke-synthetic-student"
DEFAULT_SAMPLE=(
  cyb-001-identify-security-risks        # automatic/hybrid baseline
  cyb-007-secure-ssh-configuration-review  # grading_mode: automatic
  cyb-005-unauthorized-account-change-review  # grading_mode: instructor_review
  cyb-031-siem-ingestion-health          # mid-catalog, different topic area
  cyb-060-final-soc-analyst-shift-simulation  # capstone, instructor_review
)
labs=("${@:-${DEFAULT_SAMPLE[@]}}")

declare -a cleanup_sessions=()
cleanup() {
  for sid in "${cleanup_sessions[@]:-}"; do
    [[ -n "$sid" ]] && curl -s -X DELETE "$API_BASE/api/sessions/$sid" -H "$HDR" -o /dev/null
  done
}
trap cleanup EXIT

pass_count=0
fail_count=0

for labdir in "${labs[@]}"; do
  labid=$(grep "^id:" "labs/cybersecurity/$labdir/lab.yaml" 2>/dev/null | awk '{print $2}')
  if [[ -z "$labid" ]]; then
    echo "SKIP: $labdir — no lab.yaml found (check the directory name)"
    continue
  fi
  echo "=== $labid ($labdir) ==="

  start_resp=$(curl -s -X POST "$API_BASE/api/labs/$labid/start" -H "$HDR" -H "Content-Type: application/json")
  ok=$(echo "$start_resp" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{console.log(JSON.parse(d).ok)}catch{console.log('false')}})")
  if [[ "$ok" != "true" ]]; then
    echo "  FAIL: could not start session — $start_resp"
    fail_count=$((fail_count + 1))
    continue
  fi
  sessionId=$(echo "$start_resp" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{console.log(JSON.parse(d).data.session.sessionId)})")
  sandboxRef=$(echo "$start_resp" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{console.log(JSON.parse(d).data.session.sandboxRef)})")
  cleanup_sessions+=("$sessionId")
  echo "  session started: $sessionId (sandbox $sandboxRef)"

  solve_out=$(node scripts/cyber-mechanical-solver.mjs "$labdir" 2>&1)
  if echo "$solve_out" | head -1 | grep -q "^set -e$"; then
    echo "$solve_out" | docker exec -i "$sandboxRef" bash > /dev/null 2>&1
  else
    echo "  WARN: no mechanical solve script for this lab — smoke test only checks start+verify-endpoint reachability, not a real pass"
  fi

  check_resp=$(curl -s -X POST "$API_BASE/api/sessions/$sessionId/check" -H "$HDR" -H "Content-Type: application/json")
  passed=$(echo "$check_resp" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{console.log(JSON.parse(d).data.passed)}catch{console.log('error')}})")

  if [[ "$passed" == "true" ]]; then
    echo "  PASS: Verify reports passed=true"
    pass_count=$((pass_count + 1))
  else
    echo "  FAIL: Verify did not report passed=true ($check_resp)"
    fail_count=$((fail_count + 1))
  fi

  # End the session now, not only in the exit trap — maxActiveSessionsPerStudent
  # is 1 by design (BETA-P0-009), so leaving a session ACTIVE here would make
  # every subsequent lab in this sample fail with STUDENT_SESSION_LIMIT_REACHED
  # for a reason that has nothing to do with that lab's own grading.
  curl -s -X DELETE "$API_BASE/api/sessions/$sessionId" -H "$HDR" -o /dev/null
  echo "  session ended: $sessionId"
done

echo
echo "=== SMOKE TEST SUMMARY: $pass_count passed, $fail_count failed, $((${#labs[@]})) total ==="
[[ "$fail_count" -eq 0 ]]
