FROM node:20-alpine

WORKDIR /app

# Instalar dependencias primero para aprovechar la caché de capas
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY src ./src

# Ejecutar como usuario sin privilegios
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app

EXPOSE 3000

CMD ["node", "src/server.js"]
