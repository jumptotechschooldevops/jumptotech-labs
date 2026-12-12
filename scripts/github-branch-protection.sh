#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Prepare (and, only on explicit confirmation, apply) branch protection on
# `main` — release-checklist.md row A-23.
#
#   scripts/github-branch-protection.sh            # prints the plan, changes nothing
#   scripts/github-branch-protection.sh --apply     # requires --yes-i-have-owner-approval too
#
# `gh api .../branches/main/protection` returns 404 today: no protection
# exists, and has not since this was first flagged on 2026-09-28. A red or
# unreviewed commit can reach `main`, and from there the beta host, with
# nothing in GitHub stopping it.
#
# This script does NOT run by default. Repository-setting changes need the
# repo owner's explicit, in-the-moment approval — not a standing instruction
# — so the default action is to print exactly what would be sent and exit 0
# without calling the GitHub API. Only `--apply --yes-i-have-owner-approval`
# together perform the change, and even then it asks one more time.
#
# Required status checks below are every job quality-gates.yml and
# codeql.yml currently run on push/PR to main (14 contexts). If a workflow
# job is renamed or added, this list and the one in release-checklist.md
# both need updating together — a stale required-check list either blocks
# every merge (a renamed job never reports) or protects nothing (a new job
# is not required).
# ---------------------------------------------------------------------------
set -euo pipefail

REPO="jumptotechschooldevops/jumptotech-labs"

CONTEXTS='[
  "gates",
  "postgres-integration",
  "kind-integration",
  "sandbox-integration",
  "catalog-runtime",
  "networking-integration",
  "docker-integration",
  "terminal-integration",
  "sandboxd-integration",
  "tls-edge-integration",
  "browser-ux",
  "browser-e2e",
  "Analyze (javascript-typescript)",
  "Analyze (actions)"
]'

PAYLOAD=$(cat <<JSON
{
  "required_status_checks": {
    "strict": true,
    "contexts": ${CONTEXTS}
  },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
)

usage() {
  cat <<USAGE
Usage:
  $0                                        # print the plan, change nothing (default)
  $0 --apply --yes-i-have-owner-approval    # apply after a final confirmation prompt
  $0 --undo --yes-i-have-owner-approval     # remove branch protection (DELETE)

This never runs unattended. It is meant to be run by hand, by a repository
admin, after the owner has said yes to applying it right now.
USAGE
}

APPLY=false
UNDO=false
APPROVED=false

for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=true ;;
    --undo) UNDO=true ;;
    --yes-i-have-owner-approval) APPROVED=true ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; usage; exit 1 ;;
  esac
done

echo "Repository: ${REPO}"
echo "Current state:"
gh api "repos/${REPO}/branches/main/protection" 2>&1 | head -5 || true
echo
echo "Proposed required-status-checks payload (PUT .../branches/main/protection):"
echo "${PAYLOAD}"
echo

if [[ "${UNDO}" == true ]]; then
  if [[ "${APPROVED}" != true ]]; then
    echo "Refusing: --undo given without --yes-i-have-owner-approval. No change made." >&2
    exit 1
  fi
  read -r -p "Type REMOVE to delete branch protection on ${REPO}#main: " confirm
  [[ "${confirm}" == "REMOVE" ]] || { echo "Not confirmed. No change made."; exit 1; }
  gh api -X DELETE "repos/${REPO}/branches/main/protection"
  echo "Branch protection removed."
  exit 0
fi

if [[ "${APPLY}" != true ]]; then
  echo "Dry run only (default). Nothing was sent to GitHub."
  echo "Re-run with --apply --yes-i-have-owner-approval to apply this exact payload."
  exit 0
fi

if [[ "${APPROVED}" != true ]]; then
  echo "Refusing: --apply given without --yes-i-have-owner-approval. No change made." >&2
  exit 1
fi

read -r -p "Type APPLY to set branch protection on ${REPO}#main with the payload above: " confirm
[[ "${confirm}" == "APPLY" ]] || { echo "Not confirmed. No change made."; exit 1; }

echo "${PAYLOAD}" | gh api -X PUT "repos/${REPO}/branches/main/protection" --input -
echo
echo "Applied. Verifying:"
gh api "repos/${REPO}/branches/main/protection" --jq '.required_status_checks.contexts | length'
echo "Undo at any time: $0 --undo --yes-i-have-owner-approval"
