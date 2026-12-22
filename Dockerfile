# syntax=docker/dockerfile:1

# --- Étape 1 : construction de l'interface + dépendances de production ---
FROM node:22-bookworm-slim AS build

WORKDIR /app

# Outils de compilation utilisés seulement si aucun binaire précompilé
# n'est disponible pour better-sqlite3 (par exemple sur arm64).
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build \
  && npm prune --omit=dev \
  && npm cache clean --force

# --- Étape 2 : image d'exécution minimale ---
FROM node:22-bookworm-slim AS runtime

ARG GIT_SHA=unknown

LABEL org.opencontainers.image.title="NOYAU — Dev Console" \
      org.opencontainers.image.description="Tableau de bord développeur personnel : projets, tâches, notes, clés API et API REST pour agents IA." \
      org.opencontainers.image.source="https://github.com/nexos20lv/noyau" \
      org.opencontainers.image.url="https://github.com/nexos20lv/noyau" \
      org.opencontainers.image.documentation="https://github.com/nexos20lv/noyau#10-docker-deployment" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.revision=$GIT_SHA

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    NOYAU_RUNTIME=docker \
    NOYAU_REVISION=$GIT_SHA

WORKDIR /app

COPY package.json package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY server ./server
COPY scripts ./scripts
COPY bin ./bin
COPY cli ./cli
COPY shared ./shared

RUN mkdir -p /data && chown -R node:node /data
USER node

VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || process.env.SERVER_PORT || 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
