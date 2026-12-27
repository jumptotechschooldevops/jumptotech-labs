# syntax=docker/dockerfile:1
#
# Validation-only PagerDuty Events API v2-compatible sink
# (scripts/pagerduty-sink.ts, test-support/pagerduty-sink.ts). Never used by
# `prod`, by the default dev stack, or by CI — only by the five-student
# validation gate's own isolated run, and only when that run's .env also
# points Alertmanager at alertmanager.validation.yml
# (docker-compose.observability.yml's own comment explains the pairing).
#
# No native build step, no Docker CLI, no node-pty: the sink's only
# dependency is Node's own `node:http`, so this is a single stage.

FROM node:22-bookworm-slim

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
COPY test-support/package.json              test-support/package.json

# tsx is a root devDependency and the only thing this image runs the source
# through — no `--omit=dev` here, unlike the real runtime images, because
# this one genuinely needs it at container start, not just at build time.
RUN npm ci --workspace @jumptotech/test-support --include-workspace-root \
 && npm cache clean --force

COPY package.json package-lock.json tsconfig.base.json ./
COPY scripts/pagerduty-sink.ts scripts/pagerduty-sink.ts
COPY test-support/pagerduty-sink.ts test-support/pagerduty-sink.ts
COPY test-support/tsconfig.json     test-support/tsconfig.json

# Owns nothing it runs on: a bug in a validation-only sink cannot rewrite its
# own source, same discipline as every other image in this repo.
RUN chown -R root:root /app && chmod -R a+rX,a-w /app
COPY --chmod=0444 scripts/check-runtime-entrypoint.cjs /usr/local/lib/jtt-check-runtime-entrypoint.cjs

ENV HOME=/tmp \
    PORT=18091

USER node
RUN node /usr/local/lib/jtt-check-runtime-entrypoint.cjs /app/scripts/pagerduty-sink.ts
EXPOSE 18091

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||18091)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--import", "tsx", "/app/scripts/pagerduty-sink.ts"]
