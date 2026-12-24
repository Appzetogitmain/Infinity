# Build from the project root: docker build -f backend/Dockerfile .
FROM node:22-bookworm-slim AS base
# Prisma's migration engine needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# Same folder layout as the repository, because the backend imports ../shared.
WORKDIR /repo/backend
COPY backend/package.json backend/package-lock.json ./

# Full tools: also used to run migrations and the seed.
FROM base AS tools
COPY backend/prisma.config.ts ./
# Only the schema, so a new migration does not reinstall every package.
COPY backend/prisma/schema ./prisma/schema
RUN --mount=type=cache,target=/root/.npm npm ci
COPY backend ./
COPY shared ../shared
RUN npm run build
CMD ["npm", "run", "db:deploy"]

FROM base AS production-packages
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts

# Small image for the API and the worker.
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=production-packages /repo/backend/node_modules ./node_modules
COPY --from=tools /repo/backend/dist ./dist
# A new Docker volume takes over this owner, so the API may write to it.
RUN mkdir /storage && chown node:node /storage
USER node
CMD ["node", "dist/server.js"]
