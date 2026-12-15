# Multi-stage Dockerfile for AYAT Studio Coolify preview
# Stage 1: Build Studio (Vite + React + TypeScript)
FROM node:22-alpine AS studio-builder
WORKDIR /app
# Install frontend deps only (smaller, faster)
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install-cache \
    npm ci --ignore-scripts
COPY src ./src
COPY index.html tsconfig.json vite.config.ts ./
RUN npm run build

# Stage 2: Runtime — Node gateway + Python runtime + SQLite
FROM node:22-alpine AS runtime
WORKDIR /app

# Python + build tools for native deps
RUN apk add --no-cache python3 py3-pip gcc g++ make && \
    python3 -m pip install --no-cache-dir --upgrade pip

# Node app files
COPY package.json bun.lock ./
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

# Persistent SQLite data directory
ENV AYAT_DATA_DIR=/data/ayat
ENV PORT=3000
ENV NODE_ENV=production
ENV DISABLE_HMR=true
EXPOSE 3000

# Health check: gateway + Python daemon readiness
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health/ready || exit 1

# Run the Node gateway; it supervises the Python daemon internally
CMD ["npm", "run", "start"]
