# The one production image for both installations, docker-compose.yml and docker-compose.coolify.yml.
# No secret is needed to build it and none may be passed as a build argument.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
WORKDIR /app
RUN npm install -g pnpm@11.4.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && node scripts/build-tools.mjs

# Everything the app needs at runtime, and nothing else. The pipeline builds this stage once, tests it in the browser and
# hands exactly this result to the final image (--build-context artifact=…), so nothing is compiled a second time.
FROM scratch AS artifact
COPY --from=build /app/.next/standalone /app
COPY --from=build /app/.next/static /app/.next/static
COPY --from=build /app/public /app/public
COPY --from=build /app/dist/scripts /app/scripts
COPY --from=build /app/db/migrations /app/db/migrations

FROM base AS run
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 MEDIA_ROOT=/data/media
# The base image is fixed to a digest. Security fixes of Alpine that are newer than it come from here.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
  && mkdir -p /data/media && chown 1000:1000 /data/media && chmod 700 /data/media
COPY --from=artifact /app ./
# Shown in the settings. The pipeline passes the version of the release, an own build may leave it out.
ARG APP_VERSION=""
ENV APP_VERSION=$APP_VERSION
# 1000 is the user "node" of the base image. A number, so that the host and Kubernetes can check it.
USER 1000:1000
VOLUME /data/media
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
