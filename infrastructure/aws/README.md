# AWS infrastructure as code — not yet applied

Written for the five-student private beta, per the 2026-12-11 infra audit and
the owner's Phase 2 approval. **Nothing in this directory has been run against
a real AWS account.** No `terraform init -backend=false`-only validation has
happened; no `plan`, no `apply`, no credentials configured anywhere in this
worktree. Applying it is a separate, later decision that still needs the
owner's go-ahead on cost, and separately on IAM (this plan creates one scoped
IAM role) and on DNS (this plan deliberately does *not* touch DNS at all — see
below).

## Proposed instance and itemized monthly cost

| | Value |
|---|---|
| **Instance type** | **c6i.2xlarge** (8 vCPU, 16 GiB RAM) |
| AMI | Ubuntu 24.04 LTS, resolved via Canonical's SSM parameter at apply time |
| Region | us-east-1 (`var.aws_region`) |
| EBS | 100 GB gp3, encrypted, 3000 IOPS / 125 MB/s baseline (no extra cost) |
| Elastic IP | 1, associated (so the DNS record never has to move) |
| Inbound | 80 and 443 only, from `0.0.0.0/0`. No SSH — administration is SSM Session Manager |
| IAM | One role: `AmazonSSMManagedInstanceCore`, plus (only if `backup_bucket_enabled=true`) put/get on one named S3 bucket |
| Metadata | IMDSv2 required, hop limit 1 |

| Cost line | Estimate |
|---|---|
| EC2 c6i.2xlarge on-demand (~$0.34/hr × 730h) | ≈ $248/mo |
| EBS gp3, 100 GB | ≈ $8/mo |
| Data transfer (estimate, five students) | ≈ $10/mo |
| Elastic IP (free while attached to a running instance) | $0/mo |
| S3 off-host backup (only if `backup_bucket_enabled=true`) | ≈ $1/mo |
| SSM / CloudWatch basic | $0/mo (free tier) |
| **Estimated total** | **≈ $267/mo** — under the $350/mo cap |

This is the audit's "floor" configuration, chosen specifically to fit the
budget constraint. It is **not validated against the worst-case lab mix**: the
repository's own deployment runbook notes that five concurrent Kubernetes-track
sessions alone need ~10 vCPU / 10 GiB of quota, which an 8 vCPU host cannot
fully cover alongside the platform's own ~1.4 GiB idle footprint. The
recommended alternative, `c6i.4xlarge` (16 vCPU, 32 GiB, ≈$535/mo total),
removes that gap but exceeds the $350 cap and needs separate owner approval if
`make beta-validate` / `capacity:classroom --students 5 --extra-students 1` on
the real host shows the floor is insufficient. Change `var.instance_type` only
with that evidence and that approval in hand — not preemptively.

## What this deliberately does not do

- **No `terraform apply`, ever, from this task.** Validate with
  `terraform init && terraform validate` only (downloads the provider plugin,
  makes no AWS API calls, creates nothing).
- **No DNS.** `outputs.tf` prints the Elastic IP; creating the
  `labs.jump2techdevops.com` A record is a manual, separate action for the
  owner, matching the "no DNS changes without explicit approval" constraint.
  This plan does not define any `aws_route53_record` resource.
- **No IAM beyond the one scoped role** in `iam.tf` — SSM core, and
  conditionally one bucket's objects. Applying this plan does create that
  role, which is an IAM change; get the owner's explicit sign-off on this
  exact policy before the first `terraform apply`, same as for cost.
- **No paid resource is created by writing or validating this code.** Cost
  only starts at `terraform apply` against a real account with real
  credentials — neither exists yet in this worktree.

## Before the first real apply

1. Owner approves: instance type and cost (table above), the IAM role in
   `iam.tf`, and separately provides or approves the DNS step.
2. Configure a remote backend (`versions.tf` has none on purpose — nothing to
   track state for yet) and real AWS credentials, outside this repo.
3. `terraform init && terraform plan` — review the plan output line by line
   before anyone runs `apply`.
4. After `apply`: take `outputs.public_ip`, create the DNS A record by hand,
   then follow `docs/runbooks/private-beta-deployment.md` from host setup
   onward (TLS, secrets, `prod up`, the full on-host validation sequence).
