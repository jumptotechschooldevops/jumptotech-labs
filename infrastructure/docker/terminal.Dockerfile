# syntax=docker/dockerfile:1
#
# JumpToTech Labs — terminal gateway.
#
# This is the only container that runs a shell. It therefore gets the
# tightest treatment: a dedicated unprivileged `student` user, no Docker
# socket, no host mounts, and no source for any other service.
#
# It carries the `docker` CLI because Docker-track students type `docker`
# commands — but it carries no way to reach the host daemon. There is no socket
# mounted and no DOCKER_HOST in the image; each PTY is given `DOCKER_HOST`,
# `DOCKER_TLS_VERIFY`, and a `DOCKER_CERT_PATH` pointing at a certificate valid
# for exactly one session's sandbox, fetched per session and deleted with the
# shell. Pointing the CLI anywhere else fails TLS verification.

FROM node:22-bookworm-slim AS build

# node-pty is a native addon and must be compiled.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json        apps/api/package.json
COPY apps/web/package.json        apps/web/package.json
COPY services/observability/package.json    services/observability/package.json
COPY services/lab-orchestrator/package.json services/lab-orchestrator/package.json
COPY services/progress/package.json         services/progress/package.json
COPY services/terminal/package.json         services/terminal/package.json
COPY services/verifier/package.json         services/verifier/package.json

# Lifecycle scripts run here on purpose: node-pty is compiled in this stage.
RUN npm ci --omit=dev --workspace @jumptotech/terminal --include-workspace-root \
 && npm cache clean --force \
 && node -e "require('node-pty'); console.log('node-pty built OK')"

# ---------------------------------------------------------------------------

FROM node:22-bookworm-slim

ARG KUBECTL_VERSION=v1.34.2
ARG DOCKER_CLI_VERSION=27.3.1
ARG DOCKER_COMPOSE_VERSION=v2.33.0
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
ARG DOCKER_COMPOSE_SHA256_AMD64=6395dbb256db6ea28d5c6695bc9bc33866c07ad1c93792f8d85857f1c21c34ee
ARG DOCKER_COMPOSE_SHA256_ARM64=03a42a0fc0614ffc3c9ebca521cab75e02c427b68e45e3f6867d9510b9a28818

# The Compose plugin is installed because it runs *client-side*: `docker compose
# up` reads the student's compose.yaml out of this container's workspace and
# talks to their sandbox daemon over TLS. DOCKER-008 depends on it being here,
# not in the sandbox image.
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl less vim-tiny jq; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) karch=amd64; darch=x86_64; ksum="$KUBECTL_SHA256_AMD64"; dsum="$DOCKER_CLI_SHA256_AMD64"; csum="$DOCKER_COMPOSE_SHA256_AMD64" ;; \
      arm64) karch=arm64; darch=aarch64; ksum="$KUBECTL_SHA256_ARM64"; dsum="$DOCKER_CLI_SHA256_ARM64"; csum="$DOCKER_COMPOSE_SHA256_ARM64" ;; \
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
    install -d -m 0755 /usr/local/libexec/docker/cli-plugins; \
    curl -fsSLo /usr/local/libexec/docker/cli-plugins/docker-compose \
      "https://github.com/docker/compose/releases/download/${DOCKER_COMPOSE_VERSION}/docker-compose-linux-${darch}"; \
    echo "${csum}  /usr/local/libexec/docker/cli-plugins/docker-compose" | sha256sum -c -; \
    chmod 0755 /usr/local/libexec/docker/cli-plugins/docker-compose; \
    docker --version; \
    docker compose version; \
    apt-get purge -y --auto-remove curl; \
    rm -rf /var/lib/apt/lists/*

# The service's own account (SEC-ARCH-2). It is not a student: every session's
# shell runs as a uid of its own that the api assigns (1900000000 and up), and
# no account needs to exist for it. No login shell, no home.
RUN groupadd --system --gid 1002 jtt-terminal \
 && useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin \
      --uid 1002 --gid 1002 jtt-terminal

WORKDIR /app

COPY --from=build /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.base.json ./
COPY services/observability services/observability
COPY services/lab-orchestrator services/lab-orchestrator
COPY services/terminal        services/terminal

# npm does not hoist every dependency to the root of the tree: a workspace's own
# dependency can be installed inside that workspace, and `prom-client` — which
# services/observability/src/metrics.ts imports — is placed at
# services/observability/node_modules/prom-client by the lockfile. The installed
# tree is therefore more than /app/node_modules, and a runtime stage that copies
# only the root one ships a service that cannot start. Until the host's own
# node_modules was excluded from the build context this was hidden: the source
# COPY above carried the host's copy in.
# services/observability/test/runtime-image-dependencies.test.ts holds every
# Dockerfile to this, driven by the lockfile.
COPY --from=build /app/services/observability/node_modules ./services/observability/node_modules
COPY --from=build /app/services/lab-orchestrator/node_modules ./services/lab-orchestrator/node_modules

# Neither the service nor any shell owns anything in /app, so a student cannot
# modify the service that is hosting them.
RUN chown -R root:root /app && chmod -R a+rX,a-w /app
COPY --chmod=0444 scripts/check-runtime-entrypoint.cjs /usr/local/lib/jtt-check-runtime-entrypoint.cjs
RUN /usr/bin/setpriv --reuid=jtt-terminal --regid=jtt-terminal --clear-groups -- \
    node /usr/local/lib/jtt-check-runtime-entrypoint.cjs /app/services/terminal/src/index.ts

# HOME is the service's, not a student's: each shell gets a home of its own.
ENV HOME=/tmp \
    NODE_ENV=production \
    TERMINAL_PORT=4001 \
    TERMINAL_WORKDIR=/home/student \
    TERMINAL_WORKSPACE_ROOT=/home/student/workspaces

# SEC-ARCH-2: deliberately no `USER`. The container starts as root only so that
# `setpriv` (CMD below) can launch the service as `jtt-terminal` holding exactly
# SETUID, SETGID and CHOWN as ambient capabilities — run it with `cap_drop: ALL`
# plus those three and `no-new-privileges`. The service then starts each
# session's shell as that session's own uid, holding nothing
# (services/terminal/src/shell-identity.ts), and refuses to start in production
# as root, without those capabilities, with any other, or without
# no_new_privs.
USER root
WORKDIR /app
EXPOSE 4001

# The start period is the api's (api.Dockerfile): this service also compiles
# its TypeScript at start, which took minutes on a loaded host, and a failing
# check inside the period costs a healthy start nothing. With 10 s, `up --wait`
# failed a slow start, and a service waiting on this one never started.
# 10 s, not 3: the probe boots a `node -e` process of its own, which took most
# of 3 s at load 20–40 (2026-09-28 observability drill), and this service was
# marked unhealthy while serving.
HEALTHCHECK --interval=15s --timeout=10s --start-period=300s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.TERMINAL_PORT||4001)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# One process, so SIGTERM from tini reaches the shutdown handler: the tsx CLI
# ran it as a child and ended it before the handler ran (api.Dockerfile).
# `setpriv` execs node in its own place, so that stays true.
CMD ["/usr/bin/setpriv", "--reuid=jtt-terminal", "--regid=jtt-terminal", "--clear-groups", \
     "--inh-caps=-all,+setuid,+setgid,+chown", "--ambient-caps=-all,+setuid,+setgid,+chown", "--", \
     "node", "--import", "tsx", "/app/services/terminal/src/index.ts"]
