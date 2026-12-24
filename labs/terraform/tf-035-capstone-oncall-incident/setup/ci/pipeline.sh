#!/bin/sh
set -eu
terraform init -input=false
terraform validate
terraform plan -out=plan.tfplan
terraform show -json plan.tfplan > plan.json
