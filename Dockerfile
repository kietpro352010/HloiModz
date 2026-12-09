# Dockerfile 2-stage tối giản cho Next.js 16 Standalone trên Node 24 Alpine (tối ưu Render Free 512MB RAM)

# -----------------------------------------------------------------------------
# Stage 1: Cài đặt production/build dependencies & build Next.js Standalone
# -----------------------------------------------------------------------------
FROM node:24-alpine AS builder
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    RAYON_NUM_THREADS=1 \
    UV_THREADPOOL_SIZE=4

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error

ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ARG RENDER=false

ENV NODE_ENV=production \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY \
    RENDER=$RENDER

COPY . .

RUN npm run build && node scripts/check-secrets.mjs --require-build

# -----------------------------------------------------------------------------
# Stage 2: Runner gọn nhẹ single-process standalone chạy bằng tài khoản non-root
# -----------------------------------------------------------------------------
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=10000 \
    HOSTNAME=0.0.0.0 \
    NODE_OPTIONS="--max-old-space-size=384" \
    UV_THREADPOOL_SIZE=4

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/.next/BUILD_ID ./.copied-build-id
COPY --from=builder --chown=nextjs:nodejs /app/scripts/trigger-reconcile.mjs ./scripts/trigger-reconcile.mjs

USER nextjs

EXPOSE 10000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:10000/api/health?lite=1 || exit 1

CMD ["node", "server.js"]
