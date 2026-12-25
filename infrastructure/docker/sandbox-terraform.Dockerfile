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
ARG LOCAL_PROVIDER_VERSION=2.9.1
ARG RANDOM_PROVIDER_VERSION=3.9.1
# TF-EXPANSION-005 / TF-014 — hashicorp/kubernetes is mirrored for its real,
# provider-defined nested blocks (`spec`, `container`, `metadata`), which no
# existing mirrored provider has (confirmed: `terraform providers schema -json`
# against local/random/builtin-terraform showed zero block_types anywhere).
# Every lab using it is plan-only and never applies — the provider's own
# `terraform plan` succeeds and can be saved with exit 0 even with no
# reachable Kubernetes API (confirmed by hand before this change), so the
# sandbox stays fully offline at runtime; only this image's own *build* step
# needs network, exactly like local/random already do. See
# docs/terraform-expansion/21-core-curriculum-completion.md.
ARG KUBERNETES_PROVIDER_VERSION=3.6.0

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

# Mirror exactly the providers the shipped labs declare. Adding a provider to a
# lab means adding it here too — which is the point: the set of things a student
# can reach is a decision, not a default.
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) platform=linux_amd64 ;; \
      arm64) platform=linux_arm64 ;; \
    esac; \
    mkdir -p /tmp/mirror-src /opt/terraform/mirror; \
    printf 'terraform {\n  required_providers {\n    local  = { source = "hashicorp/local",  version = "%s" }\n    random = { source = "hashicorp/random", version = "%s" }\n    kubernetes = { source = "hashicorp/kubernetes", version = "%s" }\n  }\n}\n' \
      "${LOCAL_PROVIDER_VERSION}" "${RANDOM_PROVIDER_VERSION}" "${KUBERNETES_PROVIDER_VERSION}" > /tmp/mirror-src/providers.tf; \
    cd /tmp/mirror-src; \
    terraform providers mirror -platform="${platform}" /opt/terraform/mirror; \
    rm -rf /tmp/mirror-src

# --- runtime stage ----------------------------------------------------------
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf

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
COPY --from=tools /opt/terraform/mirror /opt/terraform/mirror

RUN set -eux; \
    mkdir -p /etc/terraform; \
    printf 'provider_installation {\n  filesystem_mirror {\n    path    = "/opt/terraform/mirror"\n    include = ["registry.terraform.io/*/*"]\n  }\n}\n' \
      > /etc/terraform/cli.tfrc; \
    chmod 0644 /etc/terraform/cli.tfrc; \
    chmod -R a+rX /opt/terraform/mirror; \
    terraform version

ENV TF_CLI_CONFIG_FILE=/etc/terraform/cli.tfrc \
    TF_IN_AUTOMATION=1 \
    CHECKPOINT_DISABLE=1

USER student
WORKDIR /home/student

CMD ["sleep", "infinity"]
