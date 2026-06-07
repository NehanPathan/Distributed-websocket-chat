FROM oven/bun:1-alpine

WORKDIR /app

# Copy package files and install dependencies
COPY package.json bun.lockb* ./
RUN bun install --frozen-lockfile 2>/dev/null || bun install

# Copy source and public files
COPY index.ts ./
COPY public/ ./public/

EXPOSE 9000

CMD ["bun", "run", "index.ts"]
