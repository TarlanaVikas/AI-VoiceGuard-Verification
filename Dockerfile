FROM node:20-alpine

WORKDIR /app

# Install pinned production dependencies reproducibly
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application source, frontend assets, sample data, and utility scripts
COPY src ./src
COPY public ./public
COPY sample-data ./sample-data
COPY scripts ./scripts

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
