# Fixed reviewed Node/Bookworm multi-architecture manifest; runtime tested separately.
ARG OUTFOOT_IMAGE_TARGET=api
FROM node:24.22.0-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS build
WORKDIR /build
COPY . .
RUN test ! -e .local && test ! -e .git && test ! -e apps/web/.env.m06a-canary
RUN npm ci --no-audit --no-fund && node scripts/patch-postgres.mjs --check
# Public review-banner boolean (not a secret). Production default false; container:build passes an explicit true
# for local synthetic review images. Declared after npm ci and only in this stage, so final images do not carry it.
ARG OUTFOOT_SYNTHETIC_ENVIRONMENT=false
RUN OUTFOOT_SYNTHETIC_ENVIRONMENT="$OUTFOOT_SYNTHETIC_ENVIRONMENT" npm run web:build-node && npm run api:build && npm run worker:build
# Keep the lockfile as the only dependency authority. Runtime has no installation step.
RUN node deploy/docker/runtime-deps.mjs /runtime-api zod @aws-sdk/client-s3 @aws-sdk/s3-request-presigner better-auth @better-auth/kysely-adapter pg @hono/node-server

FROM node:24.22.0-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS api
ENV NODE_ENV=production PORT=8080 OUTFOOT_BIND_HOST=0.0.0.0 OUTFOOT_WEB_ROOT=/app/web
WORKDIR /app
COPY --from=build /build/apps/api/dist/index.js ./index.mjs
COPY --from=build /build/apps/web/dist/node ./web
COPY --from=build /runtime-api/node_modules ./node_modules
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 CMD ["node","--input-type=module","-e","try{const r=await fetch('http://127.0.0.1:'+Number(process.env.PORT)+'/api/v1/live',{signal:AbortSignal.timeout(3000)});process.exit(r.ok?0:1)}catch{process.exit(1)}"]
ENTRYPOINT ["node","index.mjs"]

FROM node:24.22.0-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS worker
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /build/apps/worker/dist/index.js ./index.mjs
COPY --from=build /build/node_modules/zod ./node_modules/zod
USER 1000:1000
ENTRYPOINT ["node","index.mjs"]

# Railway builds the final stage. Select api/worker with this non-secret build ARG;
# explicit local --target api/worker continues to select the original stages.
FROM ${OUTFOOT_IMAGE_TARGET} AS railway
