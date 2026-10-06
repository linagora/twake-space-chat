# syntax=docker/dockerfile:1
# Production image (twake-react-app section 10): the static build served by
# nginx as a non-root user; the runtime configuration comes from the
# environment at start (docker/40-twake-env.sh), so one image runs everywhere.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
# The example and any local configuration must not ship
RUN npm run build && rm -f dist/.env.example.js dist/.env.js

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY docker/nginx/embed-headers.conf /etc/nginx/snippets/embed-headers.conf
COPY --chmod=0755 docker/40-twake-env.sh /docker-entrypoint.d/40-twake-env.sh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
