# Multi-stage Dockerfile for nullreport-frontend.
#
# Stage 1 (builder): runs `vite build` to produce the static SPA.
# Stage 2 (runtime): nginx serves the static files and reverse-proxies
#   /api -> backend container.
#
# Build with:
#   docker build -t nullreport-frontend .

# --- Stage 1: builder --------------------------------------------------------
# Runs on the build machine's own platform: the output is plain static files,
# the same for every target, so a multi-arch build never runs Node under
# emulation (slow, and it has hung CI under QEMU).
FROM --platform=$BUILDPLATFORM node:22-alpine AS frontend-builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit

COPY . .
RUN npm run build

# --- Stage 2: runtime --------------------------------------------------------
FROM nginx:1.27-alpine AS frontend-runtime

# Replace the default nginx config with ours (serves the SPA + proxies /api).
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Static SPA assets from the builder. Force readable permissions because
# Vite's build output can land with restrictive perms (umask varies), and
# nginx runs as the non-root `nginx` user inside the container.
COPY --from=frontend-builder /app/dist /usr/share/nginx/html
RUN chmod -R a+rX /usr/share/nginx/html

EXPOSE 80

# nginx:alpine's default ENTRYPOINT runs nginx in the foreground already.
