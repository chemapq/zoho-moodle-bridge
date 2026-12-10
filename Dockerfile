# API del puente Zoho ↔ Moodle. El widget no va aquí: se sube a Zoho (apps/widget, npm run empaquetar).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/widget/package.json apps/widget/
RUN npm ci -w @zmb/api --include-workspace-root --ignore-scripts --no-audit --no-fund
COPY apps/api apps/api
RUN cd apps/api && npx prisma generate && npm run build && npm prune --omit=dev -w @zmb/api

FROM node:24-alpine
WORKDIR /app/apps/api
ENV NODE_ENV=production PORT=3030
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/apps/api/package.json /app/apps/api/prisma.config.ts ./
COPY --from=build /app/apps/api/prisma ./prisma
COPY --from=build /app/apps/api/dist ./dist
USER node
EXPOSE 3030
# Una sola instancia: aplica las migraciones pendientes y arranca.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
