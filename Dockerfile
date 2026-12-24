FROM node:24-bookworm-slim AS base
WORKDIR /game
RUN npm install --global pnpm@12.8.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY packages/poker-engine/package.json packages/poker-engine/
COPY packages/protocol/package.json packages/protocol/

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=2567 POKER_DB=/game/data/poker.sqlite
RUN pnpm --filter @deveek/server... install --prod --frozen-lockfile && mkdir /game/data && chown node:node /game/data
COPY --from=build /game/apps/server/dist ./apps/server/dist
COPY --from=build /game/apps/client/dist ./apps/client/dist
USER node
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=5s CMD ["node","-e","fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/server/dist/main.mjs"]
