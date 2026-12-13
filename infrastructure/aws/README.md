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
| **Instance type** | **c6i.2xlarge** (8 vCPU, 16 GiB RAM), On-Demand |
| AMI | Ubuntu 24.04 LTS, resolved via Canonical's SSM parameter at apply time |
| Region | **us-east-1** (`var.aws_region`) |
| EBS | 100 GB gp3, encrypted, 3000 IOPS / 125 MB/s baseline (no extra cost) |
| Elastic IP | 1, associated (so the DNS record never has to move) |
| Inbound | 80 and 443 only, from `0.0.0.0/0`. No SSH — administration is SSM Session Manager |
| IAM | One role: `AmazonSSMManagedInstanceCore`, plus (while `backup_bucket_enabled=true`, the default) put/get/list — never delete — on one S3 bucket |
| Metadata | IMDSv2 required, hop limit 1 |
| Alerting | PagerDuty (`pagerduty_configs`, Events API v2, Free plan) for critical alerts, prepared in `infrastructure/observability/alertmanager/alertmanager.yml` — no AWS cost |
| Backup | S3, encrypted (SSE-S3), versioned, private, 90-day lifecycle expiry (`s3.tf`) |

| Cost line | Estimate | Note |
|---|---|---|
| EC2 c6i.2xlarge On-Demand (~$0.34/hr × 730h) | ≈ $248/mo | us-east-1 On-Demand |
| EBS gp3, 100 GB | ≈ $8/mo | included IOPS/throughput baseline |
| **Public IPv4 address** | ≈ **$3.65/mo** | AWS has billed every public IPv4 address, including an attached Elastic IP, since 2024-02-01 ($0.005/hr) — corrected from this plan's first draft, which wrongly called it free |
| Data transfer out (estimate, five students) | ≈ $10/mo | rough; the account-wide 100 GB/mo free tier likely absorbs most of a 5-student beta's traffic, so this is conservative |
| Route 53 hosted zone (DNS) | ≈ $0.50/mo | the zone only; the `labs.jump2techdevops.com` record itself is free. **Not created by this plan** — see below |
| S3 off-host backup | ≈ $1–2/mo | daily archives at the drill's measured size, 90-day retention; negligible at this scale |
| CloudWatch / SSM | $0/mo | within the always-free tier at this scale |
| ACM | $0/mo (not applicable) | no AWS-managed load balancer terminates TLS in this design; nginx/certbot handles it |
| PagerDuty alerting | $0/mo | Free plan, no usage cost at this scale |
| **Estimated total** | **≈ $272/mo** | under the $350/mo cap |

This is the audit's "floor" configuration, chosen specifically to fit the
budget constraint. It is **not validated against the worst-case lab mix**: the
repository's own deployment runbook notes that five concurrent Kubernetes-track
sessions alone need ~10 vCPU / 10 GiB of quota, which an 8 vCPU host cannot
fully cover alongside the platform's own ~1.4 GiB idle footprint. The
recommended alternative, `c6i.4xlarge` (16 vCPU, 32 GiB, ≈$540/mo total with
the same corrections above), removes that gap but exceeds the $350 cap and
needs separate owner approval if `make beta-validate` /
`capacity:classroom --students 5 --extra-students 1` on the real host shows
the floor is insufficient. Change `var.instance_type` only with that evidence
and that approval in hand — not preemptively.

## What this deliberately does not do

- **No `terraform apply`, ever, from this task.** Validate with
  `terraform init && terraform validate` only (downloads the provider plugin,
  makes no AWS API calls, creates nothing).
- **No DNS.** `outputs.tf` prints the Elastic IP; creating the
  `labs.jump2techdevops.com` A record is a manual, separate action for the
  owner, matching the "no DNS changes without explicit approval" constraint.
  This plan does not define any `aws_route53_record` resource.
- **No IAM beyond the one scoped role** in `iam.tf` — SSM core, and
  put/get/list (never delete) on one S3 bucket. Applying this plan does
  create that role, which is an IAM change; get the owner's explicit
  sign-off on this exact policy before the first `terraform apply`, same
  as for cost.
- **No paid resource is created by writing or validating this code.** Cost
  only starts at `terraform apply` against a real account with real
  credentials — neither exists yet in this worktree.
- **No routing key or other credential is in this plan.** The PagerDuty
  receiver is wired in `alertmanager.yml` with a `routing_key_file` (never
  committed); see
  `infrastructure/observability/alertmanager/secrets/README.md`.

## Before the first real apply

1. Owner approves: instance type and cost (table above), the IAM role in
   `iam.tf`, and separately provides or approves the DNS step.
2. Configure a remote backend (`versions.tf` has none on purpose — nothing to
   track state for yet) and real AWS credentials, outside this repo.
3. `terraform init && terraform plan` — review the plan output line by line
   before anyone runs `apply`.
4. After `apply`: take `outputs.public_ip`, create the DNS A record by hand;
   take `outputs.backup_bucket_name` and set `BACKUP_S3_BUCKET` and
   `BACKUP_COPY_HOOK=scripts/backup-copy-hook-s3.sh` in the host's `.env`;
   install the real PagerDuty routing key
   (`infrastructure/observability/alertmanager/secrets/README.md`); then
   follow `docs/runbooks/private-beta-deployment.md` from host setup onward
   (TLS, secrets, `prod up`, the full on-host validation sequence).
5. Prove the backup path for real: after the first `scripts/db-backup.sh`
   run, `BACKUP_S3_BUCKET=<name> scripts/restore-validate-s3.sh` — downloads
   the archive back and restores it into a disposable PostgreSQL container,
   so the decision in item 6 of the owner's approval is backed by a round
   trip, not just a successful upload.

## Upgrading the approved AMI

`compute.tf`'s `aws_ssm_parameter.ubuntu_24_04` resolves Canonical's current
Ubuntu 24.04 AMI fresh at every `plan`/`apply` — it is never pinned in this
repository. The deploy role's `RunInstancesOnlyTheApprovedAmiExactId`
statement, in both `deploy-identity-policy.json` and its boundary mirror,
must independently name that exact AMI id via `ec2:ImageID`, because
`ec2:Owner` does not reliably resolve to Canonical's numeric account id for
this AMI — confirmed 2026-12-13 via `sts:DecodeAuthorizationMessage` against
a real denied `RunInstances` call: the populated value was the owner
*alias* `"amazon"` (AWS's label for its own curated quick-start catalog, not
specific to Canonical), not `099720109477`. Conditioning on the alias
instead would have worked, but widens the statement to every AMI AWS
publishes that way, not just this one — `ec2:ImageID` keeps it to exactly
one.

Whenever Canonical publishes a new Ubuntu 24.04 patch AMI, the next
`terraform plan` will already show `aws_instance.host` as a replacement —
review that AMI id change the same way you'd review any other plan diff,
then before applying:

1. Resolve the new AMI id (the plan's diff already shows it, or run
   `aws ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id`).
2. Update `ec2:ImageID` in both `deploy-identity-policy.json` and
   `deploy-identity-boundary-policy.json` to the new AMI id — same PR,
   same CI, same administrator-applies-the-live-policy flow as any other
   change to these files.
3. Re-plan and confirm it matches what you expect before approving `apply`.

This is the only place the AMI id needs to match anything by hand; nothing
else in this repository pins it.
