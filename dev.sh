#!/usr/bin/env bash
# Start the whole site for local development: PostgreSQL, the FastAPI backend (port 8000) and the Next.js frontend
# (port 3000). Ctrl+C stops both servers.
#
#   ./dev.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_PORT=8000
WEB_PORT=3000

port_in_use() { ss -ltnH "sport = :$1" 2>/dev/null | grep -q .; }

for port in "$API_PORT" "$WEB_PORT"; do
  if port_in_use "$port"; then
    echo "Port $port is already in use. Stop whatever is running there first." >&2
    exit 1
  fi
done

# PostgreSQL
if ! pg_isready -q; then
  echo "Starting PostgreSQL (may ask for your sudo password)..."
  sudo service postgresql start
fi

# API, in the background; stopped when this script exits
echo "Starting the API on http://localhost:$API_PORT ..."
(
  cd "$ROOT/backend"
  # shellcheck disable=SC1091
  source venv/bin/activate
  exec uvicorn app.main:app --reload --port "$API_PORT"
) &
API_PID=$!

cleanup() {
  echo
  echo "Stopping the API..."
  kill "$API_PID" 2>/dev/null || true
  wait "$API_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

for _ in $(seq 1 30); do
  curl -sf "http://localhost:$API_PORT/health" >/dev/null && break
  if ! kill -0 "$API_PID" 2>/dev/null; then
    echo "The API failed to start (see the output above)." >&2
    exit 1
  fi
  sleep 1
done

# Frontend, in the foreground
echo "Starting the website on http://localhost:$WEB_PORT  (Ctrl+C stops everything)"
cd "$ROOT/frontend"
npm run dev -- --port "$WEB_PORT"
