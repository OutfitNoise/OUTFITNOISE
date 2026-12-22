# Throw-away image for the browser jobs: starts the tested artefact, before the real image exists. It is never published.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
LABEL org.outfitnoise.harness=true
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 MEDIA_ROOT=/data/media
RUN mkdir -p /data/media && chown 1000:1000 /data/media && chmod 700 /data/media
# Always comes from outside (--build-context artifact=…), there is no stage of this name here, so hadolint cannot see it.
# hadolint ignore=DL3022
COPY --from=artifact /app ./
USER 1000:1000
CMD ["node", "server.js"]
