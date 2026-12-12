#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# One-time bootstrap: creates a scoped IAM user + role for Terraform, so the
# account root user is never used for provisioning again. This is the one
# sanctioned use of root credentials AWS itself documents — create your IAM
# entities, then stop using root. Nothing here generates, prints, or writes
# a secret anywhere: it creates IAM objects only. The access key for
# jtt-deploy-operator is a separate, deliberate manual step (see the
# runbook this script prints at the end) — not run by this script, so the
# secret never passes through this script's output.
#
#   scripts/aws-bootstrap-deploy-identity.sh              # create everything
#   scripts/aws-bootstrap-deploy-identity.sh --dry-run    # print, create nothing
#
# Idempotent: re-running after a successful run reports each object already
# exists and changes nothing.
# ---------------------------------------------------------------------------
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
POLICY_FILE="$REPO_ROOT/infrastructure/aws/deploy-identity-policy.json"
TRUST_FILE="$REPO_ROOT/infrastructure/aws/deploy-identity-trust-policy.json"

USER_NAME="jtt-deploy-operator"
ROLE_NAME="jtt-terraform-deploy"
POLICY_NAME="jtt-terraform-deploy-policy"
ASSUME_POLICY_NAME="jtt-deploy-operator-assume-role"

log() { printf '%s aws-bootstrap: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

DRY_RUN=false
[ "${1-}" = "--dry-run" ] && DRY_RUN=true

command -v aws >/dev/null 2>&1 || { log "ERROR: aws CLI required"; exit 1; }
[ -f "$POLICY_FILE" ] || { log "ERROR: $POLICY_FILE not found"; exit 1; }
[ -f "$TRUST_FILE" ] || { log "ERROR: $TRUST_FILE not found"; exit 1; }

CALLER_ARN=$(aws sts get-caller-identity --query Arn --output text)
log "running as: $CALLER_ARN"
if [[ "$CALLER_ARN" != *":root" ]]; then
  log "WARNING: not running as root. That's fine if you're re-running this as jtt-deploy-operator itself (it cannot create IAM objects for itself — expect AccessDenied below) or as some other already-scoped identity. The intended one-time caller is root."
fi

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
log "account: $ACCOUNT_ID"

if $DRY_RUN; then
  log "--dry-run: would create IAM user '$USER_NAME', role '$ROLE_NAME', policy '$POLICY_NAME'"
  log "policy document: $POLICY_FILE"
  log "trust document: $TRUST_FILE"
  exit 0
fi

# --- 1. The user who may only assume the role below, nothing else ---------
# Created first: IAM validates a trust policy's principal ARN against an
# entity that already exists, so the role in step 2 would fail with
# "Invalid principal" if this ran second.
if aws iam get-user --user-name "$USER_NAME" >/dev/null 2>&1; then
  log "user $USER_NAME already exists — skipping creation"
else
  aws iam create-user \
    --user-name "$USER_NAME" \
    --tags Key=Purpose,Value=jtt-private-beta-terraform-deploy \
    >/dev/null
  log "created user $USER_NAME (no console password, no permissions of its own)"
fi

# --- 2. The role Terraform will actually act as ---------------------------
if aws iam get-role --role-name "$ROLE_NAME" >/dev/null 2>&1; then
  log "role $ROLE_NAME already exists — skipping creation"
else
  aws iam create-role \
    --role-name "$ROLE_NAME" \
    --assume-role-policy-document "file://$TRUST_FILE" \
    --description "Scoped Terraform deployment role for the jumptotech-labs private beta - not an application runtime role" \
    >/dev/null
  log "created role $ROLE_NAME"
fi

aws iam put-role-policy \
  --role-name "$ROLE_NAME" \
  --policy-name "$POLICY_NAME" \
  --policy-document "file://$POLICY_FILE"
log "attached/updated inline policy $POLICY_NAME on $ROLE_NAME"

# --- 3. The user's only permission: assume that role, nothing else --------
cat > /tmp/jtt-assume-policy.$$.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "sts:AssumeRole", "Resource": "arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME}" }
  ]
}
JSON
aws iam put-user-policy \
  --user-name "$USER_NAME" \
  --policy-name "$ASSUME_POLICY_NAME" \
  --policy-document "file:///tmp/jtt-assume-policy.$$.json"
rm -f "/tmp/jtt-assume-policy.$$.json"
log "attached/updated $USER_NAME's only permission: assume $ROLE_NAME, nothing else"

cat <<EOF

Done. Created, zero secrets involved:
  - IAM role  $ROLE_NAME  (what Terraform actually acts as — least-privilege policy, review it at $POLICY_FILE)
  - IAM user  $USER_NAME  (can only assume that one role; no standing permissions, no console password)

Next step — NOT run by this script, deliberately, so a credential never passes through it:
  1. Generate an access key for $USER_NAME yourself, either in the AWS Console
     (IAM > Users > $USER_NAME > Security credentials > Create access key), or
     by running this yourself in your own terminal (not through me):
       aws iam create-access-key --user-name $USER_NAME
  2. Configure it as its own named profile, interactively, in your own terminal:
       aws configure --profile jtt-deploy
  3. Verify, then mint a short-lived session for the actual Terraform run:
       aws sts get-caller-identity --profile jtt-deploy
       aws sts assume-role --profile jtt-deploy \\
         --role-arn arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME} \\
         --role-session-name terraform-deploy --duration-seconds 3600
     Export the returned AccessKeyId/SecretAccessKey/SessionToken as
     AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY/AWS_SESSION_TOKEN before running
     terraform — those expire in one hour regardless of what happens to them.
EOF
