# Dockerfile multi-stage chuẩn cho Next.js 16 Standalone trên Node 24 Alpine (tối ưu Render Free 512MB RAM)

# -----------------------------------------------------------------------------
# Stage 1: Cài đặt đầy đủ dependencies để build
# -----------------------------------------------------------------------------
FROM node:24-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# -----------------------------------------------------------------------------
# Stage 2: Build ứng dụng Next.js Standalone & kiểm tra chống rò rỉ khóa bí mật
# -----------------------------------------------------------------------------
FROM node:24-alpine AS builder
WORKDIR /app

ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ARG RENDER=false

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV RENDER=$RENDER
ENV RAYON_NUM_THREADS=1
ENV UV_THREADPOOL_SIZE=4

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN npm run build && node scripts/check-secrets.mjs --require-build

# -----------------------------------------------------------------------------
# Stage 3: Runner gọn nhẹ single-process standalone chạy bằng tài khoản non-root
# -----------------------------------------------------------------------------
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=10000
ENV HOSTNAME=0.0.0.0
ENV NODE_OPTIONS="--max-old-space-size=384"
ENV UV_THREADPOOL_SIZE=4

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/.next/BUILD_ID ./.copied-build-id
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts

USER nextjs

EXPOSE 10000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:10000/api/health?lite=1 || exit 1

CMD ["node", "server.js"]
