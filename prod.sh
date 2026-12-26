#!/usr/bin/env bash
# The only way from this PC to the LIVE database (docs/superpowers/specs/2026-12-26-hosting-design.md).
#
#   ./prod.sh run <command...>   run a command against live, e.g. ./prod.sh run python data_pipeline/load_weather.py
#   ./prod.sh upload-models      copy data_pipeline/data/ model files to the server
#   ./prod.sh refresh-local      replace the LOCAL database with a copy of live
#   ./prod.sh psql               a read-only psql session on live
#
# Opens an SSH tunnel for the one command and closes it after; asks you to type "live" first. The live password is
# read from the server each time and never stored here. EXPECTED_DATABASE makes the pipeline's name guard accept live
# for this command only. PROD_DRY_RUN=1 prints what would run.
set -euo pipefail
shopt -s inherit_errexit   # a failing live_url inside $(...) must abort the script

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
[[ -f prod.env ]] || { echo "prod.env missing: copy prod.env.example and fill it in" >&2; exit 1; }
# shellcheck disable=SC1091
source <(tr -d '\r' < prod.env)   # tolerate Windows line endings (an editor or core.autocrlf can add them)
: "${PROD_SSH:?}" "${PROD_DIR:?}" "${PROD_LOCAL_PORT:?}"

LIVE_DB=afl_analytics_live
LOCAL_DB=afl_analytics
SOCKET="$(mktemp -u /tmp/btp-tunnel.XXXXXX)"
DRY="${PROD_DRY_RUN:-}"

do_() {
  if [[ -n "$DRY" ]]; then   # dry run: print the command, with any URL password redacted
    local a shown=()
    for a in "$@"; do shown+=("$(printf '%s' "$a" | sed -E 's#(postgresql://[^:/]+:)[^@]*@#\1<redacted>@#')"); done
    echo "+ ${shown[*]}"
  else "$@"; fi
}

confirm() {   # confirm <word> <what>
  [[ -n "$DRY" ]] && return 0
  read -r -p "This will $2. Type '$1' to continue: " answer
  [[ "$answer" == "$1" ]] || { echo "Cancelled." >&2; exit 1; }
}

open_tunnel() {
  do_ ssh -f -N -M -S "$SOCKET" -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 -o ServerAliveCountMax=6 \
    -L "127.0.0.1:${PROD_LOCAL_PORT}:127.0.0.1:5432" "$PROD_SSH"
}
close_tunnel() {
  # release the server lock first (ending the held ssh command), then close the master
  kill "${LOCK_PID:-}" 2> /dev/null || true
  do_ ssh -S "$SOCKET" -O exit "$PROD_SSH" 2>/dev/null || true
}

hold_server_lock() {   # refuse if a server pipeline job runs; else hold its lock until this script exits
  [[ -n "$DRY" ]] && { echo "+ (hold $PROD_DIR/pipeline.lock on the server)"; return 0; }
  # The remote side takes the lock (flock exits 75 if it is held), prints "held", then waits on cat: the lock is
  # released when the connection closes (close_tunnel kills this ssh). Its stdin is a fifo this script holds open
  # read-write (so cat never sees end-of-file); its stdout is a second fifo we read "held" from. Both live in a
  # private directory, unlinked as soon as they are open.
  local tmp in_fifo out_fifo line="" rc=0 i
  tmp="$(mktemp -d /tmp/btp-lock.XXXXXX)"
  in_fifo="$tmp/in"; out_fifo="$tmp/out"
  mkfifo "$in_fifo" "$out_fifo"
  exec {LOCK_FD}<> "$in_fifo" {OUT_FD}<> "$out_fifo"
  rm -rf "$tmp"
  ssh -S "$SOCKET" "$PROD_SSH" "flock -n -E 75 '$PROD_DIR/pipeline.lock' sh -c 'echo held; exec cat > /dev/null'" \
    <&"$LOCK_FD" >&"$OUT_FD" &
  LOCK_PID=$!
  rc=1
  for ((i = 0; i < 30; i++)); do   # up to ~30 s for the remote side to confirm
    if read -r -t 1 -u "$OUT_FD" line && [[ "$line" == held ]]; then rc=0; break; fi
    if ! kill -0 "$LOCK_PID" 2> /dev/null; then
      wait "$LOCK_PID" || rc=$?   # ssh ended without confirming: its exit status says why
      [[ $rc -ne 0 ]] || rc=1
      break
    fi
  done
  if [[ $rc -eq 0 ]]; then return 0; fi
  if [[ $rc -eq 75 ]]; then
    echo "A pipeline job is running on the server (it holds $PROD_DIR/pipeline.lock): try again when it finishes." >&2
  else
    echo "Could not take the server's pipeline lock (ssh/flock failed): not running." >&2
  fi
  exit 1
}

live_url() {
  local password
  if [[ -n "$DRY" ]]; then password='<from server>'; else
    password="$(ssh "$PROD_SSH" "grep '^POSTGRES_PASSWORD=' '$PROD_DIR/deploy/.env' | cut -d= -f2-")"
    [[ -n "$password" ]] || { echo "could not read POSTGRES_PASSWORD from $PROD_DIR/deploy/.env on the server" >&2; exit 1; }
  fi
  echo "postgresql://afl_user:${password}@127.0.0.1:${PROD_LOCAL_PORT}/${LIVE_DB}"
}

local_url() {
  local url
  url="$(grep '^DATABASE_URL=' data_pipeline/.env | cut -d= -f2- | tr -d '"' || true)"
  [[ -n "$url" ]] || { echo "DATABASE_URL is missing from data_pipeline/.env" >&2; exit 1; }
  local hostport="${url#*@}"; hostport="${hostport%%/*}"
  local host="${hostport%%:*}" port=5432
  [[ "$hostport" == *:* ]] && port="${hostport##*:}"
  [[ "$host" == localhost || "$host" == 127.0.0.1 ]] || { echo "local DATABASE_URL host must be localhost or 127.0.0.1, not $host" >&2; exit 1; }
  [[ "$port" != "$PROD_LOCAL_PORT" ]] || { echo "local DATABASE_URL port $port is the live tunnel port" >&2; exit 1; }
  [[ "${url##*/}" == "$LOCAL_DB" ]] || { echo "data_pipeline/.env DATABASE_URL must point at $LOCAL_DB" >&2; exit 1; }
  echo "$url"
}

cmd="${1:-}"; shift || true
case "$cmd" in
  run)
    [[ $# -gt 0 ]] || { echo "usage: ./prod.sh run <command...>" >&2; exit 1; }
    confirm live "run '$*' against the LIVE database"
    trap close_tunnel EXIT
    open_tunnel
    hold_server_lock
    url="$(live_url)"
    # shellcheck disable=SC1091
    [[ -f data_pipeline/venv/bin/activate ]] && source data_pipeline/venv/bin/activate
    do_ env DATABASE_URL="$url" EXPECTED_DATABASE="$LIVE_DB" "$@"
    ;;
  upload-models)
    confirm live "copy data_pipeline/data/ model files to the LIVE server"
    do_ rsync -av --include='*.joblib' --include='*.json' --exclude='*' \
      data_pipeline/data/ "$PROD_SSH:$PROD_DIR/models/"
    ;;
  refresh-local)
    target="$(local_url)"
    confirm local "REPLACE your local $LOCAL_DB database with a copy of live"
    maint="${target%/*}/postgres"   # the local server's maintenance database
    dump="$(mktemp /tmp/btp-live.XXXXXX.dump)"
    trap 'rm -f "${dump:-}"; close_tunnel' EXIT
    open_tunnel
    url="$(live_url)"
    do_ pg_dump -Fc -d "$url" -f "$dump"
    do_ psql "$maint" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $LOCAL_DB WITH (FORCE)"
    do_ psql "$maint" -v ON_ERROR_STOP=1 -c "CREATE DATABASE $LOCAL_DB OWNER afl_user"
    do_ pg_restore --no-owner -d "$target" "$dump"
    echo "Local $LOCAL_DB now matches live. If your branch has newer migrations, run: cd database && npm run migrate:deploy"
    ;;
  psql)
    confirm live "open a read-only psql session on the LIVE database"
    trap close_tunnel EXIT
    open_tunnel
    url="$(live_url)"
    do_ env PGOPTIONS='-c default_transaction_read_only=on' psql "$url"
    ;;
  *)
    sed -n '2,11p' "$0"; exit 1
    ;;
esac
