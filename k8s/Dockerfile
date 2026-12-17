FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server-universal.js os.html dashboard-security.html music-studio.html preciseliens_cinematic.html MARKETPLACE_EXAMPLE.html world_tracking.html agi_cinematic_overlay.html ./
COPY web-app/ web-app/
COPY blog/index.html blog/
COPY auth-ui/v750/server.js auth-ui/v750/index.html auth-ui/v750/
USER node
CMD ["node", "server-universal.js"]
