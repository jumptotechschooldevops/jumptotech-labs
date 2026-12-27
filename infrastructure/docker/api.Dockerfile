# syntax=docker/dockerfile:1
#
# JumpToTech Labs — REST API.
#
# Runs as the non-root `node` user. Host mounts: a read-only kubeconfig, the
# read-only labs/ directory, and — when the Docker track is enabled — the host
# Docker socket.
#
# The socket is the one significant privilege in this image, and it is here
# rather than in the terminal service on purpose: this container has no shell,
# no PTY, and no path by which a student's input reaches a command line. It uses
# the socket to create and destroy per-session sandbox containers, so that the
# socket itself never has to be exposed to anything a student can reach. See
# README → Docker sandbox security.

FROM node:22-bookworm-slim

ARG KUBECTL_VERSION=v1.34.2
ARG DOCKER_CLI_VERSION=27.3.1
# SHA-256 of every download, per architecture, checked before anything is
# installed: a changed or truncated file fails the build. Change them with the
# version. kubectl's and compose's are the checksum files published beside each
# binary; docker's static tarballs have none published, so theirs were recorded
# from download.docker.com (2026-09-19). services/observability/test/
# dockerfile-downloads.test.ts holds every Dockerfile to this.
ARG KUBECTL_SHA256_AMD64=9591f3d75e1581f3f7392e6ad119aab2f28ae7d6c6e083dc5d22469667f27253
ARG KUBECTL_SHA256_ARM64=95df604e914941f3172a93fa8feeb1a1a50f4011dfbe0c01e01b660afc8f9b85
ARG DOCKER_CLI_SHA256_AMD64=9b4f6fe406e50f9085ee474c451e2bb5adb119a03591f467922d3b4e2ddf31d3
ARG DOCKER_CLI_SHA256_ARM64=4da6a6c7502b7ab561675a5ff5ac192d9b49d76d0b8847cf17ade246122279f4

# Two CLIs, both used only by the platform's own provisioning and health checks.
# Student commands never run in this container.
#
#   kubectl — the Kubernetes provider's `kubectl works?` check.
#   docker  — the Docker provider's entire interface to the host daemon, and to
#             each session's daemon via `docker exec <sandbox> docker …`. Every
#             invocation is execFile with an explicit argv array and no shell.
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) karch=amd64; darch=x86_64; ksum="$KUBECTL_SHA256_AMD64"; dsum="$DOCKER_CLI_SHA256_AMD64" ;; \
      arm64) karch=arm64; darch=aarch64; ksum="$KUBECTL_SHA256_ARM64"; dsum="$DOCKER_CLI_SHA256_ARM64" ;; \
      *) echo "unsupported architecture: $arch" >&2; exit 1 ;; \
    esac; \
    curl -fsSLo /usr/local/bin/kubectl \
      "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${karch}/kubectl"; \
    echo "${ksum}  /usr/local/bin/kubectl" | sha256sum -c -; \
    chmod 0755 /usr/local/bin/kubectl; \
    kubectl version --client=true --output=yaml >/dev/null; \
    curl -fsSLo /tmp/docker.tgz \
      "https://download.docker.com/linux/static/stable/${darch}/docker-${DOCKER_CLI_VERSION}.tgz"; \
    echo "${dsum}  /tmp/docker.tgz" | sha256sum -c -; \
    tar -xzf /tmp/docker.tgz -C /tmp docker/docker; \
    install -m 0755 /tmp/docker/docker /usr/local/bin/docker; \
    rm -rf /tmp/docker.tgz /tmp/docker; \
    docker --version; \
    apt-get purge -y --auto-remove curl; \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Dependency layer — cached until a manifest changes.
COPY package.json package-lock.json ./
COPY apps/api/package.json        apps/api/package.json
COPY apps/web/package.json        apps/web/package.json
COPY services/observability/package.json    services/observability/package.json
COPY services/lab-orchestrator/package.json services/lab-orchestrator/package.json
COPY services/progress/package.json         services/progress/package.json
COPY services/terminal/package.json         services/terminal/package.json
COPY services/verifier/package.json         services/verifier/package.json

# `--ignore-scripts`: the api needs no native addons, and skipping lifecycle
# scripts keeps the terminal service's node-pty from being compiled here (it
# would need a toolchain this image deliberately does not carry).
RUN npm ci --omit=dev --workspace @jumptotech/api --include-workspace-root --ignore-scripts \
 && npm cache clean --force

COPY tsconfig.base.json ./
COPY services/observability services/observability
COPY services/lab-orchestrator services/lab-orchestrator
COPY services/verifier        services/verifier
# Carries `migrations/` with it, so the image knows its own schema and the
# running container can apply it without fetching anything.
COPY services/progress        services/progress
COPY apps/api                 apps/api

# Make the copied workspace readable even when the checkout uses umask 077.
RUN chown -R root:root /app && chmod -R a+rX,a-w /app
COPY --chmod=0444 scripts/check-runtime-entrypoint.cjs /usr/local/lib/jtt-check-runtime-entrypoint.cjs

# HOME must be writable for the non-root user; nothing else is.
ENV HOME=/tmp \
    NODE_ENV=production \
    API_PORT=4000

USER node
RUN node /usr/local/lib/jtt-check-runtime-entrypoint.cjs /app/apps/api/src/index.ts
EXPOSE 4000

# The api transpiles its TypeScript at start (tsx), so how long it takes
# to listen depends on the host's CPU: seconds when idle, and 225 s measured on
# a laptop at load 20 (docs/development/beta-operations-2026-09-18.md). Within
# the start period a failing check does not count and the first passing one
# marks the container healthy, so a long period costs a healthy start nothing.
# A short one declared a slow start unhealthy, which made `up --wait` fail and
# `depends_on: service_healthy` refuse to start web and terminal.
#
# `/readyz` on the observability listener, not `/health` on the api port: the
# same check the observability and production overlays run, answered from
# cached probes (catalogue loaded, database reachable). `/health` reads the
# database and every provider live — 0.1–14 s measured at load 20–40 in the
# 2026-09-28 observability drill — so a serving api was declared unhealthy and
# web and terminal were never created. The 10 s timeout also covers booting the
# `node -e` probe itself, which is seconds on a loaded host.
HEALTHCHECK --interval=15s --timeout=10s --start-period=300s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.OBSERVABILITY_PORT||9400)+'/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# One process: `node --import tsx`, neither `npx tsx` nor `node …/.bin/tsx`.
# Under `npx` the process that receives SIGTERM is npm, which exits without
# passing it on (measured: exit 143 in 4 s, no `process.stopping` line). The
# tsx CLI is no better: it runs the api as a child, and on SIGTERM it ended
# that child before the child's handler ran — measured in this image under
# tini (`init: true`), `docker stop` gave exit 137 and no handler output. So
# the shutdown handler — stop the reaper, close the listeners, release the
# database pool — never ran. With `--import tsx` the api is the process tini
# signals: the same measurement gave the handler's output and exit 0, and the
# start was faster by one node process.
CMD ["node", "--import", "tsx", "apps/api/src/index.ts"]
