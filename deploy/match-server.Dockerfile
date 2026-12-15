# syntax=docker/dockerfile:1
# Build context: repository root (required for shared/map.json + app/ lockfile & server sources).
FROM node:22-bookworm-slim

WORKDIR /workspace/app

# Install only pinned production dependencies from existing lockfile (no dev/build deps, no scripts).
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm cache clean --force

# Copy only the runtime assets and TypeScript modules imported by app/server/index.ts.
COPY shared/map.json /workspace/shared/map.json
COPY app/server/index.ts app/server/service.ts app/server/store.ts app/server/escrow.ts ./server/
COPY app/src/game/practice-rules.ts app/src/game/bot.ts ./src/game/
COPY app/src/lib/map.ts ./src/lib/
COPY app/src/lib/match/rules.ts app/src/lib/match/remote-engine.ts ./src/lib/match/

# Prepare persistent JSON store directory with exclusive permissions for non-root node user.
RUN mkdir -p /data \
 && chown node:node /data \
 && chmod 0700 /data

ENV NODE_ENV=production \
    MATCH_HOST=0.0.0.0 \
    MATCH_DATABASE_PATH=/data/matches.json

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "const p = process.env.MATCH_PORT || process.env.PORT || '8787'; fetch('http://127.0.0.1:' + p + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1));"

USER node

CMD ["node", "--experimental-transform-types", "server/index.ts"]
