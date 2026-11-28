#!/usr/bin/env bash
# Stop the 24/7 REHANVIP AI supervisor and API on this device.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/server/data"
PIDFILE="$DATA/server.pid"

if [ -f "$PIDFILE" ]; then
  PID="$(cat "$PIDFILE")"
  pkill -TERM -P "$PID" 2>/dev/null || true
  kill -TERM "$PID" 2>/dev/null || true
  rm -f "$PIDFILE"
fi
pkill -f 'tsx src/main.ts' 2>/dev/null || true
pkill -f 'serve-24x7.sh' 2>/dev/null || true
if command -v termux-wake-unlock >/dev/null 2>&1; then
  termux-wake-unlock >/dev/null 2>&1 || true
fi
echo "REHANVIP AI background server stopped."
