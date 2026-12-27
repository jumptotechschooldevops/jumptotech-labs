# Disposable verification tools only, never a student runtime.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends jq python3 make openssl git ca-certificates && rm -rf /var/lib/apt/lists/*
USER node
