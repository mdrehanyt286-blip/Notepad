FROM node:26-alpine

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.22.0 --activate

# pnpm 12 requires build approval for esbuild; these files allow it.
COPY server/package.json server/pnpm-lock.yaml server/pnpm-workspace.yaml ./server/
RUN pnpm --dir server install --no-frozen-lockfile

COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./frontend/
RUN pnpm --dir frontend install --no-frozen-lockfile

COPY . .
RUN pnpm --dir server build && pnpm --dir frontend build

ENV PORT=8000 HOST=0.0.0.0 NODE_ENV=production
EXPOSE 8000
CMD ["pnpm", "--dir", "server", "start"]
