# ========== Stage 1: deps ==========
# 单独一层装依赖，能命中 docker layer cache：只有 package*.json 变了才重新装
FROM node:24-slim AS deps
WORKDIR /app

# better-sqlite3 / sharp 等 native 模块需要编译工具
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
# sharp 的 linux 平台 binary 走 optional deps，不能省；省了会导致 runtime "Could not load sharp"
RUN npm ci

# ========== Stage 2: builder ==========
FROM node:24-slim AS builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# 别把宿主 .env.local 带进镜像（secrets 走 fly secrets）
RUN rm -f .env.local .env.development.local

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ========== Stage 3: runner ==========
FROM node:24-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# 装 runtime 必要的系统依赖：sharp 的 libvips、better-sqlite3 已编译进 node_modules
# libreoffice 体积大（~400MB），demo 版按需选装；不装的话 docx→PDF 转换会失败但其它都能跑
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Next standalone 输出：把 server + 最小 node_modules + public 都搬过来
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
# 给 seed/reset 脚本预留 native better-sqlite3（standalone 已带，但确保 scripts/ 能直接 require）
COPY --from=builder /app/node_modules/better-sqlite3 ./node_modules/better-sqlite3
COPY --from=builder /app/node_modules/bcryptjs ./node_modules/bcryptjs
COPY scripts/seed-demo.ts ./scripts/seed-demo.ts

# data dir：Fly volume 会挂到这里，sqlite 文件持久
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000
CMD ["node", "server.js"]
