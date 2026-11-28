FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/engine/package.json packages/engine/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build -w @efoot/web
ENV NODE_ENV=production
EXPOSE 3001
CMD ["npm", "run", "start", "-w", "@efoot/api"]
