# Imagem única: servidor Node (API + WebSocket) servindo o cliente estático.
FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY tools/sim/package.json tools/sim/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @pacto/client build && pnpm --filter @pacto/server build
RUN pnpm --filter @pacto/server deploy --prod --legacy /out && cp -r apps/server/dist /out/dist && cp -r apps/client/dist /out/client

FROM node:22-alpine
ENV NODE_ENV=production PORT=3001 CLIENT_DIST=/app/client
WORKDIR /app
COPY --from=build /out /app
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "dist/index.js"]
