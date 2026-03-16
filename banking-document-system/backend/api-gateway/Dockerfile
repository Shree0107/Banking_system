FROM node:20-alpine

WORKDIR /app

# Install dependencies first (cached layer)
COPY package.json .
RUN npm install --omit=dev

# Copy source
COPY server.js .

# Non-root user for security
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["node", "server.js"]
