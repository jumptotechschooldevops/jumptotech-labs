variable "aws_region" {
  description = "Region for the beta host. us-east-1 priced in the cost estimate; change deliberately."
  type        = string
  default     = "us-east-1"
}

variable "instance_type" {
  description = <<-EOT
    Default c6i.2xlarge (8 vCPU / 16 GiB) is the within-$350/mo floor from
    the infra audit (2026-12-11). It is sized for a realistic mixed lab
    selection across 5 students + 1 extra capacity slot, not for all 6
    running the Kubernetes track simultaneously — that worst case needs
    ~10 vCPU / 10 GiB of quota alongside the platform's own ~1.4 GiB idle
    footprint, which this instance cannot fully cover. c6i.4xlarge (16
    vCPU / 32 GiB) removes that gap but costs roughly double, over the
    stated $350/mo cap. Confirm the floor is enough with
    `make beta-validate` and `npm run capacity:classroom -- --students 5
    --extra-students 1` on the real host before inviting students; raise
    this variable only with the owner's explicit sign-off on the added
    cost.
  EOT
  type        = string
  default     = "c6i.2xlarge"
}

variable "root_volume_size_gb" {
  description = "gp3 EBS root volume size in GiB. 100 GB floor per the audit; raise if the host run shows otherwise."
  type        = number
  default     = 100
}

variable "root_volume_iops" {
  description = "gp3 baseline IOPS. 3000 is the gp3 included baseline; no extra cost."
  type        = number
  default     = 3000
}

variable "root_volume_throughput_mbps" {
  description = "gp3 baseline throughput in MB/s. 125 is the gp3 included baseline; no extra cost."
  type        = number
  default     = 125
}

variable "ssh_access_enabled" {
  description = <<-EOT
    Deliberately false. Administration goes through SSM Session Manager
    (see iam.tf) so there is no inbound SSH to misconfigure or leave open,
    and no host listener on 0.0.0.0 for a Docker-track sandbox to reach
    (release-checklist.md row A-8). Changing this to true also needs a
    security-group change, which is a GitHub/IAM/DNS-adjacent
    infrastructure change this plan withholds without the owner's
    explicit, in-the-moment approval.
  EOT
  type        = bool
  default     = false
}

variable "backup_bucket_enabled" {
  description = <<-EOT
    True: the owner decided the off-host backup destination is S3
    (release-checklist.md D7, decided 2026-12-12). iam.tf scopes the
    instance role to put/get/list on exactly one bucket (s3.tf) — no
    delete, so a compromised host can write junk but cannot erase prior
    backups; the lifecycle rule in s3.tf ages objects out instead.
    Creating the bucket itself is still a provisioning step this plan
    does not take (`terraform plan`/`apply` are not run here at all).
  EOT
  type        = bool
  default     = true
}

variable "backup_bucket_name" {
  description = "S3 bucket name for off-host backups. Empty (default) computes one from the account id (s3.tf locals.backup_bucket_name) so nobody has to pick a globally-unique name by hand."
  type        = string
  default     = ""
}

variable "backup_retention_days" {
  description = <<-EOT
    How long a backup (and each prior version of it) stays in S3 before
    expiring. 90 days default — generous for a 5-student beta's backup
    volume (daily archives, each tens of MB going by the certification
    drill's measurements) at negligible S3 cost; not a statement about
    the recovery-point objective itself, which is the backup *schedule*
    (still DECISION REQUIRED on the host — see release-checklist.md D7).
  EOT
  type        = number
  default     = 90
}

variable "allowed_http_cidrs" {
  description = "CIDRs allowed to reach 80/443. Default world, matching the public web edge; narrow it if the beta is meant to be reachable only from known networks."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}
