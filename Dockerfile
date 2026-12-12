FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
# Node resolves DNS on its libuv pool, four threads by default. The page-load
# burst of feed requests queued the basemap's lookups behind it until they hit
# the 10 s connect timeout, and the map stayed blank until a reload. An .env
# or compose value still overrides this.
ENV UV_THREADPOOL_SIZE=64

# /app belongs to root, so the app can't create its own data folder there:
# .cache holds the saved camera catalogue and geocoder snapshot.
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs && \
    mkdir -p /app/.cache && chown nextjs:nodejs /app/.cache

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
