FROM node:20-bookworm

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps ./apps

RUN npm ci --include=dev

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx playwright install --with-deps chromium chromium-headless-shell

RUN npm run build

EXPOSE 10000

CMD ["npm", "run", "start"]
