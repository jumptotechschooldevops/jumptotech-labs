#!/bin/bash
set -euo pipefail
umask 077
docker_local() { docker --context desktop-linux "$@"; }
[[ "$(docker_local context inspect desktop-linux --format '{{.Endpoints.docker.Host}}')" == "unix://$HOME/.docker/run/docker.sock" ]]
variant=${1:-local}
case "$variant" in local|security-1|security-2) ;; *) exit 2;; esac
standard=jumptotech/lab-opentofu:1.13.14-$variant-standard
dedicated=jumptotech/lab-opentofu:1.13.14-$variant-tf014
previous=jumptotech/lab-terraform:tf067-local-standard
run() {
    docker_local run --rm -i --pull never --platform linux/amd64 --network none \
        --cap-drop ALL --security-opt no-new-privileges --cpus=1 --memory=384m \
        --user 1001:1001 --entrypoint /bin/sh "$@"
}
fixture=$(mktemp -d /private/tmp/jtt-tofu-state.XXXXXXXX)
trap 'rm -rf -- "$fixture"' EXIT
mkdir "$fixture/exchange"
chmod 0777 "$fixture/exchange"
cat > "$fixture/exchange/fixture.tf" <<'HCL'
terraform {
  required_providers {
    local = {
      source  = "registry.terraform.io/hashicorp/local"
      version = "2.9.1"
    }
    random = {
      source  = "registry.terraform.io/hashicorp/random"
      version = "3.9.1"
    }
  }
}
variable "content" { default = "disposable-original" }
resource "local_file" "probe" {
  filename = "probe.txt"
  content  = var.content
}
resource "random_pet" "probe" { length = 2 }
output "pet" { value = random_pet.probe.id }
HCL
chmod 0644 "$fixture/exchange/fixture.tf"

run -v "$fixture/exchange:/exchange:rw" "$previous" -s <<'ORIGINAL'
set -eu
umask 022
mkdir /exchange/original
cd /exchange/original
cp ../fixture.tf main.tf
terraform init -input=false -backend=false -no-color
terraform apply -auto-approve -input=false -no-color
test "$(cat probe.txt)" = disposable-original
sha256sum terraform.tfstate > /exchange/original-state.sha256
ORIGINAL

run -v "$fixture/exchange:/exchange:rw" "$standard" -s <<'STANDARD'
set -eu
umask 022
test "$(id -u)" = 1001
test "$(readlink /usr/local/bin/terraform)" = tofu
test ! -e /usr/share/licenses/jtt-experimental/terraform.LICENSE
cmp /usr/local/bin/tofu /usr/local/bin/terraform
test ! -d /opt/terraform/mirror/registry.opentofu.org/hashicorp/kubernetes
tofu version
mkdir /exchange/migration
cp /exchange/original/main.tf /exchange/original/terraform.tfstate /exchange/original/.terraform.lock.hcl /exchange/original/probe.txt /exchange/migration/
cd /exchange/migration
tofu init -input=false -backend=false -no-color
for provider in local random; do
    tofu state replace-provider -auto-approve "registry.terraform.io/hashicorp/$provider" "registry.opentofu.org/hashicorp/$provider"
done
sed -i 's,registry.terraform.io/hashicorp/,registry.opentofu.org/hashicorp/,g' main.tf
rm -f .terraform.lock.hcl
tofu providers lock -fs-mirror=/opt/terraform/mirror
tofu init -input=false -backend=false -lockfile=readonly -no-color
tofu validate -no-color
tofu output -json pet > /dev/null
tofu plan -detailed-exitcode -input=false -no-color
tofu apply -auto-approve -input=false -var content=disposable-updated -no-color
test "$(cat probe.txt)" = disposable-updated
mkdir /exchange/back
cp main.tf terraform.tfstate .terraform.lock.hcl probe.txt /exchange/back/
tofu destroy -auto-approve -input=false -var content=disposable-updated -no-color
test ! -e probe.txt
cd /exchange/original
sha256sum -c /exchange/original-state.sha256
STANDARD

run "$dedicated" -s <<'DEDICATED'
set -eu
test "$(id -u)" = 1001
test ! -d /opt/terraform/mirror/registry.opentofu.org/hashicorp/local
test ! -d /opt/terraform/mirror/registry.opentofu.org/hashicorp/random
cd "$(mktemp -d)"
cat > main.tf <<'HCL'
terraform {
  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "3.6.0"
    }
  }
}
provider "kubernetes" {
  host     = "https://127.0.0.1:1"
  insecure = true
}
resource "kubernetes_pod_v1" "probe" {
  metadata { name = "offline-probe" }
  spec {
    container {
      name  = "offline"
      image = "nginx"
    }
  }
}
HCL
tofu providers lock -fs-mirror=/opt/terraform/mirror
tofu init -input=false -backend=false -lockfile=readonly -no-color
tofu validate -no-color
tofu providers schema -json > /dev/null
tofu plan -input=false -out=plan.tfplan -no-color
tofu show -json plan.tfplan > /dev/null
test ! -e terraform.tfstate
DEDICATED
printf '%s\n' 'PASS: copied Terraform state imported; OpenTofu standard apply/destroy and dedicated offline TF-014 plan'

run -v "$fixture/exchange:/exchange:rw" "$previous" -s <<'BACK'
set -eu
cd /exchange/back
sed -i 's,registry.opentofu.org/hashicorp/,registry.terraform.io/hashicorp/,g' main.tf
rm -f .terraform.lock.hcl
for provider in local random; do
    terraform state replace-provider -auto-approve "registry.opentofu.org/hashicorp/$provider" "registry.terraform.io/hashicorp/$provider"
done
terraform providers lock -fs-mirror=/opt/terraform/mirror
terraform init -input=false -backend=false -lockfile=readonly -no-color
terraform output -json pet > /dev/null
terraform plan -detailed-exitcode -input=false -var content=disposable-updated -no-color
BACK
printf '%s\n' 'PASS: Terraform can plan from updated disposable state after reverse provider migration'
