#!/usr/bin/env bash
set -euo pipefail
git merge-base --is-ancestor 0503267b0ea615e8ed63e2fa90dcb85280a2206f HEAD
git diff --quiet 0503267b HEAD -- services/progress
python3 -B release-tf008/test_release.py
npm run validate:labs -- --strict
npm run typecheck
for area in services/verifier services/lab-orchestrator apps/api; do
  files=()
  while IFS= read -r file; do
    case "$file" in *integration*) continue;; esac
    files+=("${file#"$area/"}")
  done < <(git grep -il terraform -- "$area/test/*.test.ts")
  (( ${#files[@]} > 0 ))
  node_modules/.bin/vitest run --no-file-parallelism --root "$area" "${files[@]}"
done
