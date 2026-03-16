FROM node:20-alpine

# Tesseract.js downloads language data at runtime, but for faster cold starts
# you can pre-download: RUN wget -O /app/eng.traineddata https://...
WORKDIR /app

COPY package.json .
RUN npm install --omit=dev

COPY server.js .

RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -qO- http://localhost:5000/health || exit 1

CMD ["node", "server.js"]
