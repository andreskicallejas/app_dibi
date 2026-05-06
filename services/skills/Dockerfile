FROM node:20-alpine

# Dependencias nativas para better-sqlite3
RUN apk add --no-cache python3 make g++

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .

ENV DATA_DIR=/data
EXPOSE 3004

VOLUME ["/data"]
CMD ["node", "index.js"]
