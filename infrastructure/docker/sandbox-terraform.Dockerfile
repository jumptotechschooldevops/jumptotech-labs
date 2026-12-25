#
# JumpToTech Labs — Terraform sandbox image.
#
# Deliberately no `# syntax=` directive: this image needs nothing from the
# external Dockerfile frontend, and the built-in one is one fewer moving part
# (and one fewer network fetch) between a developer and a working sandbox.
#
# A dedicated student shell with the Terraform CLI and an offline provider mirror.
#
# ## Why a mirror
#
# Terraform labs at this level teach the language and the workflow — variables,
# locals, outputs, `init` / `plan` / `apply`, reading state. None of that needs
# a cloud account, and none of it needs the public registry at lab time.
#
# Baking a filesystem mirror of the providers the labs use, and pointing
# `TF_CLI_CONFIG_FILE` at it, buys three things at once:
#
#   1. the sandbox can run with `--network none`, so a Terraform lab has no
#      egress at all;
#   2. `terraform init` is deterministic and fast, and a registry outage cannot
#      break a student's lab;
#   3. no credential is ever needed, so no credential can ever leak.
#
# Use the mirror as the only installation method. No registry fallback.
# Do not inherit the Linux track's passwordless sudo, networking tools,
# service supervisor or Python runtime. The Linux track stays unchanged.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS base

# --- build stage: fetch the CLI and mirror the providers --------------------
FROM base AS tools

ARG TERRAFORM_VERSION=1.17.3
# SHA-256 of the release zip, per architecture, from HashiCorp's published
# terraform_<version>_SHA256SUMS; change them with the version. The providers
# need nothing here: `terraform providers mirror` verifies them itself.
ARG TERRAFORM_SHA256_AMD64=c020da3e2b9e6ab1484119034bfe4233aa2b1669fc10e2455edded020ccd0510
ARG TERRAFORM_SHA256_ARM64=f776c79bfd8ab9c2ddef36a2a2c27b8b44f9cd0ab56f7e6ce1e39e5884a985db
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl unzip; \
    rm -rf /var/lib/apt/lists/*

RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) tfarch=amd64; tfsum="$TERRAFORM_SHA256_AMD64" ;; \
      arm64) tfarch=arm64; tfsum="$TERRAFORM_SHA256_ARM64" ;; \
      *) echo "unsupported architecture: $arch" >&2; exit 1 ;; \
    esac; \
    curl -fsSLo /tmp/terraform.zip \
      "https://releases.hashicorp.com/terraform/${TERRAFORM_VERSION}/terraform_${TERRAFORM_VERSION}_linux_${tfarch}.zip"; \
    echo "${tfsum}  /tmp/terraform.zip" | sha256sum -c -; \
    unzip -q /tmp/terraform.zip -d /usr/local/bin; \
    rm /tmp/terraform.zip; \
    chmod 0755 /usr/local/bin/terraform; \
    terraform version

# Independent build stages keep the other providers out of every runtime
# layer. Both use the CLI's signed upstream provider installation.
FROM tools AS standard-mirror
ARG LOCAL_PROVIDER_VERSION=2.9.1
ARG RANDOM_PROVIDER_VERSION=3.9.1
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) platform=linux_amd64 ;; \
      arm64) platform=linux_arm64 ;; \
    esac; \
    mkdir -p /tmp/mirror-src /opt/terraform/mirror; \
    printf 'terraform {\n  required_providers {\n    local = { source = "hashicorp/local", version = "%s" }\n    random = { source = "hashicorp/random", version = "%s" }\n  }\n}\n' "${LOCAL_PROVIDER_VERSION}" "${RANDOM_PROVIDER_VERSION}" > /tmp/mirror-src/providers.tf; \
    cd /tmp/mirror-src; \
    terraform providers mirror -platform="${platform}" /opt/terraform/mirror; \
    rm -rf /tmp/mirror-src

FROM tools AS tf014-mirror
ARG KUBERNETES_PROVIDER_VERSION=3.6.0
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) platform=linux_amd64 ;; \
      arm64) platform=linux_arm64 ;; \
    esac; \
    mkdir -p /tmp/mirror-src /opt/terraform/mirror; \
    printf 'terraform {\n  required_providers {\n    kubernetes = { source = "hashicorp/kubernetes", version = "%s" }\n  }\n}\n' "${KUBERNETES_PROVIDER_VERSION}" > /tmp/mirror-src/providers.tf; \
    cd /tmp/mirror-src; \
    terraform providers mirror -platform="${platform}" /opt/terraform/mirror; \
    rm -rf /tmp/mirror-src

# --- runtime stage ----------------------------------------------------------
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf AS runtime

ENV HOME=/home/student LANG=C.UTF-8 LC_ALL=C.UTF-8 EDITOR=nano PAGER=less

# Keep the GNU tools used by the lab scripts and the broker's fixed paths.
RUN set -eux; \
    apk upgrade --no-cache; \
    apk add --no-cache bash coreutils findutils grep sed tar gzip nano less procps-ng; \
    addgroup -g 1001 student; \
    adduser -D -u 1001 -G student -s /bin/bash student; \
    chmod 0755 /home/student; \
    for path in /bin/stat /bin/cat /usr/bin/tee /bin/mkdir /bin/chmod /bin/rm /usr/bin/id /usr/bin/env /bin/sh /usr/bin/find; do test -x "$path"; done

COPY --from=tools /usr/local/bin/terraform /usr/local/bin/terraform

RUN set -eux; \
    mkdir -p /etc/terraform; \
    printf 'provider_installation {\n  filesystem_mirror {\n    path    = "/opt/terraform/mirror"\n    include = ["registry.terraform.io/*/*"]\n  }\n}\n' \
      > /etc/terraform/cli.tfrc; \
    chmod 0644 /etc/terraform/cli.tfrc; \
    terraform version

ENV TF_CLI_CONFIG_FILE=/etc/terraform/cli.tfrc \
    TF_IN_AUTOMATION=1 \
    CHECKPOINT_DISABLE=1

USER student
WORKDIR /home/student

CMD ["sleep", "infinity"]

FROM runtime AS tf014
COPY --from=tf014-mirror /opt/terraform/mirror /opt/terraform/mirror
# Registry SHA256 pins in addition to mirror signature checks. Load the actual plugins offline.
RUN --network=none set -eu; \
    test "$(id -u)" = 1001; \
    test "$(terraform version -json | grep -c '"terraform_version": "1.17.3"')" = 1; \
    cd /opt/terraform/mirror; \
    test "$(find . -name '*.zip' | wc -l)" -eq 1; \
    case "$(uname -m)" in \
    x86_64) \
    echo 'b5a11ac3f0f5654b3e2388588f9ded2b3d589ac4ecfb2b9ae23904fd67d43b4f  registry.terraform.io/hashicorp/kubernetes/terraform-provider-kubernetes_3.6.0_linux_amd64.zip' | sha256sum -c -; \
    ;; \
    aarch64) \
    echo '0ddd8c9c8c7bdea18f88b2cfa5226f6e07745d68221091c5db4286455b7662db  registry.terraform.io/hashicorp/kubernetes/terraform-provider-kubernetes_3.6.0_linux_arm64.zip' | sha256sum -c -; \
    ;; \
    *) exit 1 ;; esac; \
    work=$(mktemp -d); cd "$work"; \
    printf '%s\n' 'terraform {' '  required_providers {' '    kubernetes = { source = "hashicorp/kubernetes", version = "3.6.0" }' '  }' '}' > main.tf; \
    terraform init -backend=false -input=false; \
    terraform providers schema -json >/dev/null; \
    cd /; rm -rf "$work"
LABEL io.jtt.terraform.profile="1.17.3:kubernetes=3.6.0:offline"

FROM runtime AS standard
COPY --from=standard-mirror /opt/terraform/mirror /opt/terraform/mirror
# Registry SHA256 pins in addition to mirror signature checks. Load the actual plugins offline.
RUN --network=none set -eu; \
    test "$(id -u)" = 1001; \
    test "$(terraform version -json | grep -c '"terraform_version": "1.17.3"')" = 1; \
    cd /opt/terraform/mirror; \
    test "$(find . -name '*.zip' | wc -l)" -eq 2; \
    case "$(uname -m)" in \
    x86_64) \
    echo 'a8ea1c155bd5e0d695a28d3c0e2f542de8844e1791ea021f015a3f08e1c059e1  registry.terraform.io/hashicorp/local/terraform-provider-local_2.9.1_linux_amd64.zip' | sha256sum -c -; \
    echo '60b4f8a8ef18f52bf8e19215229dae408bee732825964092db7c989fd2de4097  registry.terraform.io/hashicorp/random/terraform-provider-random_3.9.1_linux_amd64.zip' | sha256sum -c -; \
    ;; \
    aarch64) \
    echo 'eedffca70074ae153790fb23c4ace8d1637a60ceba4e3c42c8eaeda7c1f9d10f  registry.terraform.io/hashicorp/local/terraform-provider-local_2.9.1_linux_arm64.zip' | sha256sum -c -; \
    echo '7c7fbb8895eb75bb4de1f933e98553bd99c8d048c89a925ddba490aa5a67f7dc  registry.terraform.io/hashicorp/random/terraform-provider-random_3.9.1_linux_arm64.zip' | sha256sum -c -; \
    ;; \
    *) exit 1 ;; esac; \
    work=$(mktemp -d); cd "$work"; \
    printf '%s\n' 'terraform {' '  required_providers {' '    local = { source = "hashicorp/local", version = "2.9.1" }' '    random = { source = "hashicorp/random", version = "3.9.1" }' '  }' '}' > main.tf; \
    terraform init -backend=false -input=false; \
    terraform providers schema -json >/dev/null; \
    cd /; rm -rf "$work"
LABEL io.jtt.terraform.profile="1.17.3:local=2.9.1,random=3.9.1:offline"
