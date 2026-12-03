FROM node:20-slim AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY packages/engine/package.json packages/engine/package.json
COPY apps/mobile/package.json apps/mobile/package.json
RUN npm ci
COPY tsconfig.json ./
COPY apps/server/src apps/server/src
COPY apps/server/migrations apps/server/migrations
COPY packages/engine/src packages/engine/src
RUN ./node_modules/.bin/tsc --noEmit false --declaration false --outDir /compiled --rootDir . --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --skipLibCheck --esModuleInterop apps/server/src/main.ts apps/server/src/wallet/pg-types.d.ts packages/engine/src/index.ts

FROM node:20-slim AS production-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY packages/engine/package.json packages/engine/package.json
COPY apps/mobile/package.json apps/mobile/package.json
RUN npm ci --omit=dev --workspace apps/server --include-workspace-root

FROM node:20-slim AS runtime
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=production-dependencies --chown=node:node /app/package.json ./package.json
COPY --from=production-dependencies --chown=node:node /app/apps/server/package.json ./apps/server/package.json
COPY --from=production-dependencies --chown=node:node /app/packages/engine/package.json ./packages/engine/package.json
COPY --from=build --chown=node:node /compiled/apps/server/src ./apps/server/dist
COPY --from=build --chown=node:node /compiled/packages/engine/src ./packages/engine/dist
COPY --chown=node:node apps/server/migrations ./apps/server/migrations
RUN node -e "const fs=require('fs'); const p='packages/engine/package.json'; const j=JSON.parse(fs.readFileSync(p)); j.exports='./dist/index.js'; fs.writeFileSync(p,JSON.stringify(j)); const s='apps/server/package.json'; const k=JSON.parse(fs.readFileSync(s)); k.exports='./dist/index.js'; fs.writeFileSync(s,JSON.stringify(k))" \
 && chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/server/dist/main.js"]
