FROM postgres:15-bookworm

ENV DEBIAN_FRONTEND=noninteractive
ENV NODE_VERSION=20.11.0
ENV APP_DIR=/app
ENV DATABASE_URL="postgresql://postgres:postgres@localhost:5432/bank_reconciliation?schema=public"
ENV JWT_SECRET="bank-reconciliation-mvp-secret-key-2024"
ENV PORT=3000
ENV HOST="0.0.0.0"

RUN apt-get update && apt-get install -y \
    curl \
    git \
    && rm -rf /var/lib/apt/lists/*

RUN ARCH=$(dpkg --print-architecture) && \
    if [ "$ARCH" = "arm64" ]; then NODE_ARCH="arm64"; else NODE_ARCH="x64"; fi && \
    curl -fsSL https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz | tar -xJ -C /usr/local --strip-components=1

RUN node --version && npm --version

WORKDIR ${APP_DIR}

COPY package.json package-lock.json ./
COPY prisma ./prisma/
COPY src ./src/
COPY examples ./examples/
COPY .env ./
COPY .gitignore ./
COPY tsconfig.json ./
COPY jest.config.js ./
COPY nodemon.json ./
COPY entrypoint.sh /entrypoint.sh
COPY README.md ./

RUN git init \
    && git config user.email "docker@local.dev" \
    && git config user.name "Docker" \
    && git add -A \
    && git commit -m "Initial baseline"

RUN npm ci

RUN npx prisma generate

RUN npm run build

RUN chmod +x /entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["/entrypoint.sh"]