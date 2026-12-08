# ============================================================
# Multi-stage Dockerfile for Catan 3D Online (Monorepo)
# Express serves client/dist and Socket.io on a single PORT
# ============================================================
FROM node:20-alpine AS builder
WORKDIR /app

# Install workspace dependencies with layer caching
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/
RUN npm ci

# Copy sources & build client/dist + server/dist/index.js
COPY shared ./shared
COPY server ./server
COPY client ./client
RUN npm run build

# Prune devDependencies for lean runtime image
RUN npm prune --omit=dev

# ------------------------------------------------------------
# Production runtime
# ------------------------------------------------------------
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/server/package.json ./server/package.json
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1

CMD ["node", "server/dist/index.js"]
