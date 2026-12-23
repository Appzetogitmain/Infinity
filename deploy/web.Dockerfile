# Builds the web app and serves it with Caddy. Build from the project root.
FROM node:22-bookworm-slim AS build
WORKDIR /repo/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend ./
COPY shared /repo/shared
# Same domain as the web app, so the image works on any domain.
RUN VITE_API_URL=/api/v1 npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/frontend/dist /srv
