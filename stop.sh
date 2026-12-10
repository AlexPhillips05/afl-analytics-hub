#!/usr/bin/env bash
# Stop the local servers: the API (port 8000), the website (port 3000) and, if one was left behind, Playwright's test
# website (port 3200). Use it when ./dev.sh says a port is already in use. PostgreSQL is left running.
#
#   ./stop.sh
set -uo pipefail

PORTS=(8000 3000 3200)
NAMES=("API" "website" "Playwright test website")

pid_on() { ss -ltnpH "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2; }

stopped=0
for i in "${!PORTS[@]}"; do
  port=${PORTS[$i]}
  pid=$(pid_on "$port")
  [ -z "$pid" ] && continue
  echo "Stopping the ${NAMES[$i]} on port $port (pid $pid)..."
  kill "$pid" 2>/dev/null
  for _ in $(seq 1 10); do            # up to 5 s to shut down cleanly
    [ -z "$(pid_on "$port")" ] && break
    sleep 0.5
  done
  pid=$(pid_on "$port")
  if [ -n "$pid" ]; then
    echo "  still running; forcing it to stop"
    kill -9 "$pid" 2>/dev/null
  fi
  stopped=$((stopped + 1))
done

if [ "$stopped" -eq 0 ]; then
  echo "Nothing running on ports ${PORTS[*]}."
else
  echo "Done. Start again with ./dev.sh"
fi
