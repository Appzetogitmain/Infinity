# Builds both panels and serves them with Caddy. Build from the project root.
FROM node:22-bookworm-slim AS admin
WORKDIR /repo/frontend/admin-panel
COPY frontend/admin-panel/package.json frontend/admin-panel/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/admin-panel ./
COPY shared /repo/shared
# Same domain as the panel, so the image works on any domain.
RUN VITE_API_URL=/api/v1 npm run build

FROM node:22-bookworm-slim AS vendor
WORKDIR /repo/frontend/vendor-panel
COPY frontend/vendor-panel/package.json frontend/vendor-panel/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/vendor-panel ./
COPY shared /repo/shared
RUN VITE_API_URL=/api/v1 npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=admin /repo/frontend/admin-panel/dist /srv/admin
COPY --from=vendor /repo/frontend/vendor-panel/dist /srv/vendor
