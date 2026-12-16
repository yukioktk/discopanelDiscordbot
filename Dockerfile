FROM node:24-slim

WORKDIR /app

# primeiro só o package.json: o Docker reaproveita essa etapa enquanto as dependências não mudam
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

CMD ["node", "src/index.js"]