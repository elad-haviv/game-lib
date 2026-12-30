FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=80 DATA_DIR=/data
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
# כל המידע של הילדים נשמר כאן. ב-Coolify חייב להיות אחסון קבוע שמחובר ל-/data
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1/api/health || exit 1
CMD ["node", "server/main.ts"]
