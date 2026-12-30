# Dockerfile for nullreport-backend. One image with every feature; no build
# target needs to be chosen.
#
# Build context: REPO ROOT (not nullreport-backend/). This is required so we
# can COPY the sibling nullreport-templater/ folder, which the backend's
# package.json depends on via "nullreport-templater": "file:../nullreport-templater"
# and npm needs that path to resolve.
#
#   docker build -f nullreport-backend/Dockerfile -t nullreport-backend .

FROM node:22-alpine

RUN addgroup -S app && adduser -S app -G app

WORKDIR /app

# Templater first: the file:../nullreport-templater dep in the backend's
# package.json needs this path to exist before npm ci. The templater has its
# own deps and needs its OWN node_modules.
COPY nullreport-templater ./nullreport-templater
WORKDIR /app/nullreport-templater
RUN npm ci --omit=dev --no-audit && npm cache clean --force

WORKDIR /app
COPY nullreport-backend/package.json nullreport-backend/package-lock.json ./nullreport-backend/
WORKDIR /app/nullreport-backend
RUN npm ci --omit=dev --no-audit && npm cache clean --force

# Prisma needs its schema present to generate the client.
COPY nullreport-backend/prisma ./prisma
RUN npx prisma generate

# Application source, default templates and the start script.
COPY nullreport-backend/src ./src
COPY nullreport-backend/seed ./seed
COPY nullreport-backend/docker-entrypoint.sh ./docker-entrypoint.sh

ENV DATA_DIR=/data
# Stamped at build time from the git tag (see publish workflow). Surfaced by
# GET /api/version so the UI can show the version + "update available".
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
RUN mkdir -p /data && chown -R app:app /data /app

USER app
EXPOSE 4000

# Apply versioned migrations (baselining an existing db-push database on the
# first boot) then start. See docker-entrypoint.sh.
CMD ["sh", "docker-entrypoint.sh"]
