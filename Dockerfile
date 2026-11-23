# PIJILO — production image: the Next.js server + the shop database (SQLite) on a persistent volume at /data.
#   docker build --build-arg NEXT_PUBLIC_SITE_URL=https://pijilo.ge -t pijilo .
#   docker run -p 3000:3000 -v pijilo-data:/data --env-file .env.production pijilo
# Hosts like Railway / Render / Fly.io build this file automatically; attach a volume at /data.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci
COPY . .
# Inlined into the pages at build time (SEO links, share previews).
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=3000
COPY --from=build /app ./
VOLUME /data
EXPOSE 3000
CMD ["npm", "start"]
