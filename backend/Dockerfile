# ---------- base ----------
FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json package-lock.json ./

# ---------- dev (docker compose) ----------
FROM base AS dev
RUN npm install --global npm@11.21.2 && npm ci
COPY . .
RUN npx prisma generate
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma generate && exec npm run start:dev"]

# ---------- build ----------
FROM base AS build
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build

# ---------- prod (Kubernetes) : dernier stage = stage par défaut ----------
FROM node:22-alpine AS prod
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package.json ./
RUN mkdir -p /app/uploads
EXPOSE 3000
CMD ["node", "dist/main.js"]