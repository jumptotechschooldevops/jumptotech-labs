# syntax=docker/dockerfile:1
#
# JumpToTech Labs — sandboxd, the runtime broker.
#
# This is the only image in the platform that is *meant* to reach a container
# runtime, and the whole point of it existing is that no other one has to.
#
#   api       creates and destroys sandboxes on the runtime this service shares
#   terminal  runs student PTYs — and holds NO runtime access at all
#   sandboxd  the single process that runs `docker exec` into a sandbox
#
# It carries the `docker` CLI and node-pty and nothing else. There is no HTTP
# surface beyond `/health` and one WebSocket, no student input path that is not
# a byte stream into an already-authorised PTY, and no port published to the
# host in the compose stack — it is reachable only from the internal network.
#
# Deployment note, stated here because it is a property of the image rather than
# of the file that runs it: this process has real privilege over its runtime.
# Deploy it on a runtime node that is not the machine serving the web tier, so
# that the privilege is bounded by that node.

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
COPY services/sandboxd/package.json         services/sandboxd/package.json
COPY services/terminal/package.json         services/terminal/package.json
COPY services/verifier/package.json         services/verifier/package.json

RUN npm ci --omit=dev --workspace @jumptotech/sandboxd --include-workspace-root \
 && npm cache clean --force \
 && node -e "require('node-pty'); console.log('node-pty built OK')"

# ---------------------------------------------------------------------------

FROM node:22-bookworm-slim

ARG DOCKER_CLI_VERSION=27.3.1
# SHA-256 of every download, per architecture, checked before anything is
# installed: a changed or truncated file fails the build. Change them with the
# version. kubectl's and compose's are the checksum files published beside each
# binary; docker's static tarballs have none published, so theirs were recorded
# from download.docker.com (2026-09-19). services/observability/test/
# dockerfile-downloads.test.ts holds every Dockerfile to this.
ARG DOCKER_CLI_SHA256_AMD64=9b4f6fe406e50f9085ee474c451e2bb5adb119a03591f467922d3b4e2ddf31d3
ARG DOCKER_CLI_SHA256_ARM64=4da6a6c7502b7ab561675a5ff5ac192d9b49d76d0b8847cf17ade246122279f4

RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) darch=x86_64; dsum="$DOCKER_CLI_SHA256_AMD64" ;; \
      arm64) darch=aarch64; dsum="$DOCKER_CLI_SHA256_ARM64" ;; \
      *) echo "unsupported architecture: $arch" >&2; exit 1 ;; \
    esac; \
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

COPY --from=build /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.base.json ./
COPY services/observability services/observability
COPY services/lab-orchestrator services/lab-orchestrator
COPY services/sandboxd        services/sandboxd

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

# COPY retains the host's modes, including directories created under umask 077.
# Normalize read/traverse permissions without granting writes to the broker.
RUN chown -R root:root /app && chmod -R a+rX,a-w /app
COPY --chmod=0444 scripts/check-runtime-entrypoint.cjs /usr/local/lib/jtt-check-runtime-entrypoint.cjs

ENV HOME=/tmp \
    NODE_ENV=production \
    SANDBOXD_PORT=4002 \
    SANDBOXD_BIND=0.0.0.0

USER node
RUN node /usr/local/lib/jtt-check-runtime-entrypoint.cjs /app/services/sandboxd/src/index.ts
EXPOSE 4002

# With SANDBOXD_TLS_CERT_FILE set (BETA-P0-011) the port speaks only TLS, and
# its certificate names the runtime host rather than 127.0.0.1. The probe then
# checks that the listener accepts a connection instead of performing a
# handshake, so it never needs to skip certificate verification. It sends no
# credential either way.
# The start period is the api's (api.Dockerfile): this service also compiles
# its TypeScript at start, which took minutes on a loaded host, and a failing
# check inside the period costs a healthy start nothing. With 10 s, `up --wait`
# failed a slow start, and a service waiting on this one never started.
# 10 s, not 3: the probe boots a `node -e` process of its own, which took most
# of 3 s at load 20–40 (2026-09-28 observability drill), and this service was
# marked unhealthy while serving.
HEALTHCHECK --interval=15s --timeout=10s --start-period=300s --retries=5 \
  CMD node -e "const p=+(process.env.SANDBOXD_PORT||4002);if(process.env.SANDBOXD_TLS_CERT_FILE){require('node:net').connect(p,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))}else{fetch('http://127.0.0.1:'+p+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))}"

# One process, so SIGTERM from tini reaches the shutdown handler: the tsx CLI
# ran it as a child and ended it before the handler ran (api.Dockerfile).
CMD ["node", "--import", "tsx", "/app/services/sandboxd/src/index.ts"]
