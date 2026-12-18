FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
FROM base AS build
COPY package*.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
# The models run on the processor, so skip the large graphics-card libraries.
ENV ONNXRUNTIME_NODE_INSTALL=skip
# Downloads are kept between builds, even failed ones, so a slow connection can
# continue where it stopped.
RUN --mount=type=cache,target=/root/.npm \
  npm ci --prefer-offline --maxsockets=6 --fetch-retries=5 --fetch-timeout=600000
COPY . .
RUN npm run db:generate && npm run build

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
ENV SITE_ADDRESS=:8080
EXPOSE 8080 80 443

FROM build AS production-dependencies
RUN npm prune --omit=dev

FROM base AS api
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build --chown=node:node /app/packages/contracts/dist ./packages/contracts/dist
# Downloaded language models; mounted as a volume by Compose.
RUN mkdir models && chown node:node models
ENV NODE_ENV=production MODEL_DIR=/app/models
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/server.js"]
