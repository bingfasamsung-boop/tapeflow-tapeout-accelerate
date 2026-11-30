FROM node:22.14.0-alpine AS deps
WORKDIR /app
COPY package.json ./
RUN corepack enable && pnpm install --prod --frozen-lockfile=false --ignore-scripts

FROM node:22.14.0-alpine
ENV NODE_ENV=production
RUN addgroup -S tapeflow && adduser -S -G tapeflow -u 10001 tapeflow
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
RUN mkdir /data && chown -R tapeflow:tapeflow /app /data
USER tapeflow
EXPOSE 3010
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3010/health >/dev/null || exit 1
CMD ["node", "src/app.mjs"]
