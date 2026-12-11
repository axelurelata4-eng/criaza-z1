FROM node:22-slim
WORKDIR /app
COPY server.js package.json ./
COPY src ./src
COPY public ./public
ENV NODE_ENV=production PORT=3000 TZ=America/Lima DB_FILE=/data/agrogranja.sqlite BACKUP_DIR=/data/respaldos
VOLUME /data
EXPOSE 3000
CMD ["node", "--no-warnings", "server.js"]
