# Multi-stage Dockerfile for AYAT Studio Coolify preview
#
# Stage 1 (studio-builder):
#   Builds the Vite + React + TypeScript Studio frontend into /app/dist.
#   Installs only frontend dependencies to keep the build image small.
#
# Stage 2 (runtime):
#   Runs the Node gateway (server.ts) which supervises the Python daemon
#   (daemon.py / bridge_cli.py) internally over stdio JSON-RPC. Serves the
#   pre-built Studio dist and exposes the gateway API on PORT (3000).
#
# Build (Docker daemon required; not runnable on this host):
#   docker build -t ayat-studio:coolify-preview .
#
# Run (Coolify or plain docker):
#   docker run -p 3000:3000 \
#     -v ayat-data:/data/ayat \
#     -e PORT=3000 -e NODE_ENV=production -e DISABLE_HMR=true \
#     -e AYAT_DATA_DIR=/data/ayat \
#     ayat-studio:coolify-preview
#
# Coolify: connect this repo, set the Dockerfile path to ./Dockerfile,
# expose port 3000, and add a persistent volume mount at /data/ayat so
# SQLite (ayat_runtime/data/ayat.sqlite3) survives redeploys.
#
# Security notes:
#   - Runs as non-root user `ayat`.
#   - No secrets baked into the image; all credentials via env at runtime.
#   - Health check hits /api/gateway/health (no auth required) — not /api/health/ready
#     since that route is owner-auth gated.

# ============================================================
# Stage 1: Build Studio (Vite + React + TypeScript)
# ============================================================
FROM node:22-alpine AS studio-builder
WORKDIR /app

# Install frontend deps only (smaller, faster).
# NOTE: repo root has bun.lock but no package-lock.json, so npm ci would fail;
# npm install is used here (a package-lock.json is generated inside the build
# stage only and does not affect the runtime image).
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.npm/_cacache \
    npm install --ignore-scripts

# Copy Studio source + Vite/TS config
COPY src ./src
COPY index.html tsconfig.json vite.config.ts ./

# Build the client bundle into /app/dist (consumed by Stage 2)
RUN npm run build

# ============================================================
# Stage 2: Runtime — Node gateway + Python runtime + SQLite
# ============================================================
FROM node:22-alpine AS runtime
WORKDIR /app

# Python + build tools for native deps (Python daemon + SQLite tooling)
RUN apk add --no-cache python3 py3-pip gcc g++ make && \
    python3 -m pip install --no-cache-dir --upgrade pip

# Non-root user for the runtime process
RUN addgroup -S ayat && adduser -S ayat -G ayat

# Node app files
# tsx is a devDependency but is required at runtime by the `start` script,
# so dev deps are not omitted.
COPY package.json bun.lock ./
RUN npm install --ignore-scripts
COPY server.ts tsconfig.json vite.config.ts index.html ./
COPY scripts ./scripts
COPY src ./src
COPY --from=studio-builder /app/dist ./dist

# Python runtime
COPY ayat_runtime/requirements.txt ayat_runtime/pyproject.toml ./
RUN mkdir -p ayat_runtime && \
    cp ayat_runtime/requirements.txt ayat_runtime/pyproject.toml ayat_runtime/ && \
    python3 -m pip install --no-cache-dir -r ayat_runtime/requirements.txt
COPY ayat_runtime/ayat ./ayat_runtime/ayat
COPY ayat_runtime/daemon.py ayat_runtime/bridge_cli.py ./ayat_runtime/

# Persistent SQLite data directory — a volume should be mounted here so
# the SQLite database (ayat_runtime/data/ayat.sqlite3) survives redeploys.
ENV AYAT_DATA_DIR=/data/ayat
ENV PORT=3000
ENV NODE_ENV=production
ENV DISABLE_HMR=true
EXPOSE 3000

# Declare the persistent volume so Coolify/orchestrators can mount storage.
VOLUME ["/data/ayat"]

# Health check: gateway + Python daemon readiness via /api/gateway/health.
# Returns 200 only when the Python daemon is healthy AND SQLite responds.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/gateway/health || exit 1

# Drop privileges before starting the Node gateway; it supervises the Python
# daemon internally over stdio JSON-RPC.
USER ayat
CMD ["npm", "run", "start"]
