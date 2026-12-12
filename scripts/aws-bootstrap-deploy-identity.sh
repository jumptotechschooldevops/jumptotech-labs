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
#
# 2026-12-12 root-cause note: the trust policy files
# (deploy-identity-trust-policy.json, audit-identity-trust-policy.json)
# used to carry a `Condition: {"NumericLessThan": {"sts:DurationSeconds":
# "3601"}}` on the Allow statement, intended to cap session length. That
# condition key is not populated in the request context for a same-account
# IAM-user-to-role AssumeRole call, so the condition could never evaluate
# true — the Allow statement silently never matched, producing a bare
# AccessDenied with no hint why. IAM's own policy simulator did not catch
# this (it reported "allowed" even with the condition present), so the
# fix had to come from checking the AWS Service Authorization Reference
# against the live behavior, not from the simulator. Session length is
# capped at role-creation time instead, via `--max-session-duration 3600`
# below (already present) — that is enforced by STS regardless of what the
# caller requests with `--duration-seconds`, with no trust-policy condition
# needed. Do not add an `sts:DurationSeconds` condition back to either
# trust policy file.
#
# 2026-12-12, later the same day — privilege-escalation hardening. The fix
# above was applied by letting jtt-terraform-deploy update its own and
# jtt-billing-auditor's trust policy (iam:UpdateAssumeRolePolicy, scoped to
# role/jtt-*). That convenience was itself a live escalation path: the same
# wildcard also let the role attach AdministratorAccess to itself or its
# sibling (iam:AttachRolePolicy, no iam:PolicyARN condition), rewrite its
# own permissions (iam:PutRolePolicy, unconstrained document content), or
# create an arbitrarily-named new jtt-* role with its own trust and
# permissions (iam:CreateRole, same wildcard). All three were confirmed
# live and denied after this fix, not just reasoned about.
#
# The fix, reflected in deploy-identity-policy.json: every IAM-mutating
# action is now scoped to the exact ARNs role/jtt-private-beta-host and
# instance-profile/jtt-private-beta-host only — never a role/jtt-* wildcard,
# never jtt-terraform-deploy or jtt-billing-auditor by name. AttachRolePolicy
# additionally requires iam:PolicyARN to be exactly AmazonSSMManagedInstanceCore.
# iam:UpdateAssumeRolePolicy is removed entirely — the EC2 host role's trust
# never needs to change after creation, and no self-service trust-policy
# capability is worth reopening this vector for. A future fix *does* need
# root again, same as before this convenience was added; that is the
# intended trade-off, not an oversight.
#
# A permissions boundary (deploy-identity-boundary-policy.json) is the
# second, independent layer: it structurally never grants
# iam:PutRolePermissionsBoundary, iam:DeleteRolePermissionsBoundary, or any
# mutating IAM action against jtt-terraform-deploy/jtt-billing-auditor by
# name — so even if deploy-identity-policy.json is accidentally widened
# back to a wildcard later, the boundary's intersection still blocks
# self-escalation. Setting a role's own boundary requires a principal that
# is not itself constrained by that boundary (root, here) — this script
# does that step only when run as root; see the printed instructions if run
# any other way.
# ---------------------------------------------------------------------------
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
POLICY_FILE="$REPO_ROOT/infrastructure/aws/deploy-identity-policy.json"
BOUNDARY_FILE="$REPO_ROOT/infrastructure/aws/deploy-identity-boundary-policy.json"
EC2_HOST_BOUNDARY_FILE="$REPO_ROOT/infrastructure/aws/ec2-host-role-boundary-policy.json"
TRUST_FILE="$REPO_ROOT/infrastructure/aws/deploy-identity-trust-policy.json"
AUDIT_TRUST_FILE="$REPO_ROOT/infrastructure/aws/audit-identity-trust-policy.json"
BOUNDARY_POLICY_NAME="jtt-terraform-deploy-boundary"
EC2_HOST_BOUNDARY_POLICY_NAME="jtt-ec2-host-role-boundary"

USER_NAME="jtt-deploy-operator"
ROLE_NAME="jtt-terraform-deploy"
POLICY_NAME="jtt-terraform-deploy-policy"
AUDIT_ROLE_NAME="jtt-billing-auditor"
AUDIT_POLICY_ARN="arn:aws:iam::aws:policy/job-function/ViewOnlyAccess"
ASSUME_POLICY_NAME="jtt-deploy-operator-assume-role"

log() { printf '%s aws-bootstrap: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

DRY_RUN=false
[ "${1-}" = "--dry-run" ] && DRY_RUN=true

command -v aws >/dev/null 2>&1 || { log "ERROR: aws CLI required"; exit 1; }
[ -f "$POLICY_FILE" ] || { log "ERROR: $POLICY_FILE not found"; exit 1; }
[ -f "$TRUST_FILE" ] || { log "ERROR: $TRUST_FILE not found"; exit 1; }

CALLER_ARN=$(aws sts get-caller-identity --query Arn --output text)
log "running as: $CALLER_ARN"

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
log "account: $ACCOUNT_ID"

if $DRY_RUN; then
  log "--dry-run: would create IAM user '$USER_NAME', role '$ROLE_NAME', policy '$POLICY_NAME'"
  log "policy document: $POLICY_FILE"
  log "trust document: $TRUST_FILE"
  exit 0
fi

# 2026-12-12, privilege-escalation hardening: every write below now
# requires root. jtt-terraform-deploy's own policy no longer grants it
# any IAM action against itself or jtt-billing-auditor (by design — see
# the root-cause note above), so there is no longer a non-root identity
# that can usefully run this script at all. Failing fast and cleanly here
# beats letting `set -e` abort mid-script on the first AccessDenied.
if [[ "$CALLER_ARN" != *":root" ]]; then
  log "This script's writes all require root now (see the 2026-12-12 hardening note above). Nothing was changed. Run it again as root, or use the standalone commands in the deployment report."
  exit 1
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

# --- 2a. The deploy role's own permissions boundary: a second, ----------
# --- independent ceiling, set by this script only because we already ---
# --- know (the check above) that the caller is root. --------------------
BOUNDARY_ARN="arn:aws:iam::${ACCOUNT_ID}:policy/${BOUNDARY_POLICY_NAME}"
if aws iam get-policy --policy-arn "$BOUNDARY_ARN" >/dev/null 2>&1; then
  aws iam create-policy-version --policy-arn "$BOUNDARY_ARN" --policy-document "file://$BOUNDARY_FILE" --set-as-default >/dev/null
  log "updated existing boundary policy $BOUNDARY_ARN to the current file"
else
  aws iam create-policy --policy-name "$BOUNDARY_POLICY_NAME" --policy-document "file://$BOUNDARY_FILE" >/dev/null
  log "created boundary policy $BOUNDARY_ARN"
fi
aws iam put-role-permissions-boundary --role-name "$ROLE_NAME" --permissions-boundary "$BOUNDARY_ARN"
log "set $ROLE_NAME's permissions boundary to $BOUNDARY_ARN"

# The EC2 host role's own boundary — a separate policy object, created
# here only so it exists before Terraform's first `apply` tries to
# reference it in aws_iam_role.host's `permissions_boundary` argument.
# This script never attaches it to the host role itself; that happens
# once, implicitly, when Terraform creates jtt-private-beta-host with
# this argument set — the point is this policy object must already exist,
# and only an administrator can create it.
EC2_HOST_BOUNDARY_ARN="arn:aws:iam::${ACCOUNT_ID}:policy/${EC2_HOST_BOUNDARY_POLICY_NAME}"
if aws iam get-policy --policy-arn "$EC2_HOST_BOUNDARY_ARN" >/dev/null 2>&1; then
  aws iam create-policy-version --policy-arn "$EC2_HOST_BOUNDARY_ARN" --policy-document "file://$EC2_HOST_BOUNDARY_FILE" --set-as-default >/dev/null
  log "updated existing boundary policy $EC2_HOST_BOUNDARY_ARN to the current file"
else
  aws iam create-policy --policy-name "$EC2_HOST_BOUNDARY_POLICY_NAME" --policy-document "file://$EC2_HOST_BOUNDARY_FILE" >/dev/null
  log "created boundary policy $EC2_HOST_BOUNDARY_ARN (Terraform will attach it to jtt-private-beta-host at creation)"
fi

aws iam put-role-policy \
  --role-name "$ROLE_NAME" \
  --policy-name "$POLICY_NAME" \
  --policy-document "file://$POLICY_FILE"
log "attached/updated inline policy $POLICY_NAME on $ROLE_NAME"

# --- 2b. The read-only audit role, for the cost/resource audit ------------
# Separate from jtt-terraform-deploy on purpose: that role can create the
# approved infra but has no broad read access (EKS/RDS/ECS/ECR/logs/etc.)
# needed for a cross-service audit. ViewOnlyAccess cannot modify, create,
# or delete anything.
if aws iam get-role --role-name "$AUDIT_ROLE_NAME" >/dev/null 2>&1; then
  log "role $AUDIT_ROLE_NAME already exists — updating its trust policy to the current file (requires root; jtt-terraform-deploy no longer has iam:UpdateAssumeRolePolicy at all, by design) and skipping creation"
  aws iam update-assume-role-policy --role-name "$AUDIT_ROLE_NAME" --policy-document "file://$AUDIT_TRUST_FILE"
else
  aws iam create-role \
    --role-name "$AUDIT_ROLE_NAME" \
    --assume-role-policy-document "file://$AUDIT_TRUST_FILE" \
    --description "Read-only cross-region cost and resource audit - ViewOnlyAccess, cannot modify anything" \
    --max-session-duration 3600 \
    >/dev/null
  log "created role $AUDIT_ROLE_NAME"
fi
aws iam attach-role-policy --role-name "$AUDIT_ROLE_NAME" --policy-arn "$AUDIT_POLICY_ARN"
log "attached/confirmed AWS-managed ViewOnlyAccess on $AUDIT_ROLE_NAME"

# --- 3. The user's only permission: assume either role, nothing else ------
cat > /tmp/jtt-assume-policy.$$.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "sts:AssumeRole", "Resource": [
        "arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME}",
        "arn:aws:iam::${ACCOUNT_ID}:role/${AUDIT_ROLE_NAME}"
      ] }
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
