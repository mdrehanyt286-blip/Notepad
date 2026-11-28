#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example — edit it to add your provider keys."
fi

pnpm --dir server install >/dev/null
pnpm --dir frontend install >/dev/null

echo "Starting API on http://localhost:8000 and UI on http://localhost:5173"
pnpm --dir server dev &
SERVER_PID=$!
pnpm --dir frontend dev &
FRONTEND_PID=$!

trap 'kill $SERVER_PID $FRONTEND_PID 2>/dev/null || true' EXIT
wait
