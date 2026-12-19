# No secret is needed to build this image and none may be passed as a build argument.
FROM node:24-alpine AS base
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
WORKDIR /app
RUN npm install -g pnpm@11.4.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && node scripts/build-tools.mjs

FROM base AS run
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 MEDIA_ROOT=/data/media
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
  && mkdir -p /data/media && chown node:node /data/media && chmod 700 /data/media
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/dist/scripts ./scripts
COPY --from=build /app/db/migrations ./db/migrations
USER node
VOLUME /data/media
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
