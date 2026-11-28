#!/usr/bin/env bash
# Keep REHANVIP AI running on this device while the phone is on.
# - takes a wake lock (Termux/Termux:API when available)
# - starts the API detached from this shell
# - restarts it automatically if it exits
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER="$ROOT/server"
DATA="$SERVER/data"
LOG="$DATA/server.log"
PIDFILE="$DATA/server.pid"

mkdir -p "$DATA"
cd "$SERVER" || exit 1

if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock >/dev/null 2>&1 || true
fi

notify() {
  if command -v termux-notification >/dev/null 2>&1; then
    termux-notification --title "REHANVIP AI" --content "$1" >/dev/null 2>&1 || true
  fi
}

running() {
  [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE" 2>/dev/null)" 2>/dev/null
}

start_server() {
  setsid nohup pnpm start >>"$LOG" 2>&1 </dev/null &
  echo $! >"$PIDFILE"
  echo "[$(date '+%F %T')] server started (pid $(cat "$PIDFILE"))" >>"$LOG"
  notify "Server started — AI online on port 8000"
}

if ! running; then start_server; else notify "AI already running"; fi

while true; do
  sleep 15
  if ! running; then
    echo "[$(date '+%F %T')] server died — restarting" >>"$LOG"
    start_server
  fi
done
