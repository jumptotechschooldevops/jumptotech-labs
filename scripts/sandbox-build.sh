#!/usr/bin/env bash
#
# Build the sandbox images the container-backed tracks run on.
#
# Run once, on the host, alongside `npm run cluster:up`:
#
#   npm run sandbox:build
#
# The orchestrator never builds these. Building an image needs the Docker
# socket, and a web-facing process must not hold that capability — the same
# reason the kind cluster is created here rather than by the API.
#
# Until these exist, the Linux and Terraform providers report themselves
# unavailable and their labs are marked as such in the catalog. Nothing pretends
# to be runnable.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LINUX_IMAGE="${LINUX_SANDBOX_IMAGE:-jumptotech/lab-linux:latest}"
TERRAFORM_IMAGE="${TERRAFORM_SANDBOX_IMAGE:-jumptotech/lab-terraform:latest}"
TF014_IMAGE="${TERRAFORM_TF014_SANDBOX_IMAGE:-${TERRAFORM_IMAGE}-tf014}"
ANSIBLE_IMAGE="${ANSIBLE_SANDBOX_IMAGE:-jumptotech/lab-ansible:latest}"
CICD_IMAGE="${CICD_SANDBOX_IMAGE:-jumptotech/lab-cicd:latest}"

# Every tag, or none of them.
#
# All four tags must be private together. A partial override would replace
# the other tracks' shared latest tags, including the Terraform sandbox.
# Counted rather than compared pairwise so that adding a fourth image cannot
# reintroduce the gap by being left out of the condition.
__set_count=0
for __var in "${LINUX_SANDBOX_IMAGE:-}" "${TERRAFORM_SANDBOX_IMAGE:-}" "${ANSIBLE_SANDBOX_IMAGE:-}" "${CICD_SANDBOX_IMAGE:-}"; do
  [[ -n "${__var}" ]] && __set_count=$((__set_count + 1))
done
if [[ "${__set_count}" -ne 0 ]] && [[ "${__set_count}" -ne 4 ]]; then
  echo "Refusing to build: only some sandbox image variables are set." >&2
  echo >&2
  echo "  LINUX_SANDBOX_IMAGE     = ${LINUX_SANDBOX_IMAGE:-<unset>}" >&2
  echo "  TERRAFORM_SANDBOX_IMAGE = ${TERRAFORM_SANDBOX_IMAGE:-<unset>}" >&2
  echo "  ANSIBLE_SANDBOX_IMAGE   = ${ANSIBLE_SANDBOX_IMAGE:-<unset>}" >&2
  echo "  CICD_SANDBOX_IMAGE      = ${CICD_SANDBOX_IMAGE:-<unset>}" >&2
  echo >&2
  echo "This script builds all four, so an unset one would be written to its" >&2
  echo "shared ':latest' tag — the tag every other worktree runs from. Set all:" >&2
  echo >&2
  echo "  LINUX_SANDBOX_IMAGE=jumptotech/lab-linux:<suffix> \\" >&2
  echo "  TERRAFORM_SANDBOX_IMAGE=jumptotech/lab-terraform:<suffix> \\" >&2
  echo "  ANSIBLE_SANDBOX_IMAGE=jumptotech/lab-ansible:<suffix> \\" >&2
  echo "  CICD_SANDBOX_IMAGE=jumptotech/lab-cicd:<suffix> \\" >&2
  echo "  npm run sandbox:build" >&2
  echo >&2
  echo "Or set none, to rebuild the canonical operator images." >&2
  exit 1
fi

if [[ "$TF014_IMAGE" == "$TERRAFORM_IMAGE" || "$TF014_IMAGE" == "$LINUX_IMAGE" ||
      "$TF014_IMAGE" == "$ANSIBLE_IMAGE" || "$TF014_IMAGE" == "$CICD_IMAGE" ||
      ( -n "${TERRAFORM_TF014_SANDBOX_IMAGE:-}" && "$__set_count" != 4 ) ]]; then
  echo "TF-014 needs a separate image tag. Supply all sandbox tags for custom builds." >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "docker not found on PATH. Install Docker Desktop (or another runtime) first." >&2
  exit 1
fi

if ! docker version --format '{{.Server.Version}}' >/dev/null 2>&1; then
  echo "The Docker daemon is not responding. Start Docker and try again." >&2
  exit 1
fi

if [[ ${SANDBOX_PREBUILT_OPENTOFU:-0} == 1 ]]; then
  if [[ "$__set_count" != 4 || -z ${TERRAFORM_TF014_SANDBOX_IMAGE:-} ]]; then
    echo "Prebuilt OpenTofu requires explicit tags for all sandbox images." >&2
    exit 1
  fi
  for profile in standard tf014; do
    case "$profile" in standard) image=$TERRAFORM_IMAGE ;; tf014) image=$TF014_IMAGE ;; esac
    actual=$(docker image inspect "$image" --format '{{.Os}}/{{.Architecture}} {{index .Config.Labels "io.jtt.iac.runtime"}} {{index .Config.Labels "io.jtt.iac.cli-build"}} {{index .Config.Labels "io.jtt.iac.profile"}}')
    if [[ "$actual" != "linux/amd64 opentofu-1.13.14 jtt-security-2 $profile" ]]; then
      echo "Incorrect OpenTofu image for profile $profile: $image" >&2
      exit 1
    fi
  done
fi

echo "==> Building ${LINUX_IMAGE}"
docker build \
  --file "${REPO_ROOT}/infrastructure/docker/sandbox-linux.Dockerfile" \
  --tag "${LINUX_IMAGE}" \
  "${REPO_ROOT}"

if [[ ${SANDBOX_PREBUILT_OPENTOFU:-0} != 1 ]]; then
  echo "==> Building ${TERRAFORM_IMAGE}"
  docker build \
    --file "${REPO_ROOT}/infrastructure/docker/sandbox-terraform.Dockerfile" \
    --tag "${TERRAFORM_IMAGE}" \
    "${REPO_ROOT}"

  echo "==> Building ${TF014_IMAGE}"
  docker build --target tf014 \
    --file "${REPO_ROOT}/infrastructure/docker/sandbox-terraform.Dockerfile" \
    --tag "${TF014_IMAGE}" \
    "${REPO_ROOT}"
fi

echo "==> Building ${ANSIBLE_IMAGE}"
docker build \
  --file "${REPO_ROOT}/infrastructure/docker/sandbox-ansible.Dockerfile" \
  --tag "${ANSIBLE_IMAGE}" \
  "${REPO_ROOT}"

echo "==> Building ${CICD_IMAGE}"
docker build \
  --file "${REPO_ROOT}/infrastructure/docker/sandbox-cicd.Dockerfile" \
  --tag "${CICD_IMAGE}" \
  "${REPO_ROOT}"

echo
echo "Sandbox images ready:"
for image in "${LINUX_IMAGE}" "${TERRAFORM_IMAGE}" "${TF014_IMAGE}" "${ANSIBLE_IMAGE}" "${CICD_IMAGE}"; do
  docker image ls --format '  {{.Repository}}:{{.Tag}}  {{.Size}}' "${image}"
done
echo
echo "Restart the API (or reload the catalog) to pick up the new availability."
