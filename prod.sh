#!/usr/bin/env bash
# The only way from this PC to the LIVE database (docs/superpowers/specs/2026-12-26-hosting-design.md).
#
#   ./prod.sh release            after a merge: wait for the deploy, upload changed models, run the steps in
#                                deploy/releases/ that live hasn't had, then compare live with local
#   ./prod.sh record-models      after retraining: write the models' checksums to deploy/models.sha256 (local only)
#   ./prod.sh run <command...>   run a command against live, e.g. ./prod.sh run python data_pipeline/load_weather.py
#   ./prod.sh upload-models      copy data_pipeline/data/ model files to the server
#   ./prod.sh refresh-local      replace the LOCAL database with a copy of live
#   ./prod.sh psql               a read-only psql session on live
#
# Opens an SSH tunnel for the one command and closes it after; asks you to type "live" first. The live password is
# read from the server each time and never stored here. EXPECTED_DATABASE makes the pipeline's name guard accept live
# for this command only. PROD_DRY_RUN=1 prints what would run (release: asks the server what it still needs).
set -euo pipefail
shopt -s inherit_errexit   # a failing live_url inside $(...) must abort the script

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
[[ -f prod.env ]] || { echo "prod.env missing: copy prod.env.example and fill it in" >&2; exit 1; }
# shellcheck disable=SC1090,SC1091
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

drop_server_lock() {   # give the lock back before the script ends (a server job takes it itself)
  [[ -n "${LOCK_PID:-}" ]] || return 0
  kill "$LOCK_PID" 2> /dev/null || true
  wait "$LOCK_PID" 2> /dev/null || true
  LOCK_PID=""
  exec {LOCK_FD}>&- {OUT_FD}>&-
}

live_url() {
  local password
  if [[ -n "$DRY" ]]; then password='<from server>'; else
    password="$(ssh -S "$SOCKET" "$PROD_SSH" "grep '^POSTGRES_PASSWORD=' '$PROD_DIR/deploy/.env' | cut -d= -f2-")"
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

die() { echo "$*" >&2; exit 1; }

# on_server <command>: bash on the server, over the tunnel's connection when it is open
# (-n: it must not swallow the answer typed for confirm)
on_server() { ssh -n -S "$SOCKET" "$PROD_SSH" "bash -c $(printf '%q' "$1")"; }

wait_for_deploy() {   # wait_for_deploy <sha>: until its Deploy run on GitHub has succeeded
  local id="" i
  for ((i = 0; i < 12; i++)); do   # a run can take a moment to appear after a merge
    id="$(gh run list --workflow deploy.yml --commit "$1" --limit 1 --json databaseId --jq '.[].databaseId')"
    [[ -z "$id" ]] || break
    sleep 5
  done
  [[ -n "$id" ]] || die "No Deploy run on GitHub for ${1:0:12}."
  echo "Waiting for the deploy of ${1:0:12} (GitHub run $id)..."
  gh run watch "$id" --exit-status --interval 10 > /dev/null || die "The deploy of ${1:0:12} failed: see GitHub -> Actions. Live not touched."
}

# compare_with_local <live url>: print where live and the local database differ; never fails the release
compare_with_local() {
  local here
  echo
  if here="$(local_url)" && LIVE_DATABASE_URL="$1" LOCAL_DATABASE_URL="$here" python data_pipeline/compare_live.py; then return 0; fi
  echo "The comparison with your local database didn't run (is PostgreSQL started?). The release itself is fine."
}

release() {
  local sha status line url changed i models=() steps=() words=()
  # shellcheck source=deploy/release_lib.sh
  source deploy/release_lib.sh
  git fetch -q origin main
  sha="$(git rev-parse HEAD)"
  [[ "$sha" == "$(git rev-parse origin/main)" ]] || die "Run this from the latest main: git switch main && git pull"
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "There are uncommitted changes: live steps must run the merged code."
  changed="$(models_changed data_pipeline/data deploy/models.sha256)"
  [[ -z "$changed" ]] || die "These models on your PC aren't the ones this code expects: ${changed//$'\n'/, }
If they are right, run ./prod.sh record-models and merge the new list first."
  wait_for_deploy "$sha"

  # real lookups in a dry run too: they only read
  if [[ -z "$DRY" ]]; then trap close_tunnel EXIT; open_tunnel; fi
  status="$(on_server "cd '$PROD_DIR' && git rev-parse HEAD && source deploy/release_lib.sh && release_status .")" \
    || die "Could not read what live needs from the server."
  [[ "${status%%$'\n'*}" == "$sha" ]] || die "The server is on ${status:0:12}, not ${sha:0:12} (rolled back?). Live not touched."
  while IFS= read -r line; do
    case "$line" in
      model$'\t'*) models+=("${line#*$'\t'}") ;;
      step$'\t'*) steps+=("${line#*$'\t'}") ;;
    esac
  done <<< "$status"

  if ((${#models[@]} + ${#steps[@]} == 0)); then
    echo "Live has the models and steps this code needs: nothing to run."
  else
    echo "Live still needs:"
    if ((${#models[@]})); then echo "  upload models: ${models[*]}"; fi
    for line in "${steps[@]}"; do echo "  ${line#*$'\t'}   (${line%%$'\t'*})"; done
  fi
  [[ -z "$DRY" ]] || return 0
  # shellcheck disable=SC1091
  [[ -f data_pipeline/venv/bin/activate ]] && source data_pipeline/venv/bin/activate
  if ((${#models[@]} + ${#steps[@]} == 0)); then
    url="$(live_url)"; compare_with_local "$url"; return 0
  fi
  confirm live "do the above on the LIVE site"
  url="$(live_url)"

  if ((${#models[@]})); then
    echo; echo "== Upload models"
    hold_server_lock   # no job may read half a file
    rsync -av -e "ssh -S $SOCKET" --include='*.joblib' --include='*.json' --exclude='*' \
      data_pipeline/data/ "$PROD_SSH:$PROD_DIR/models/" || die "The upload failed. Run ./prod.sh release again."
    changed="$(on_server "cd '$PROD_DIR' && source deploy/release_lib.sh && models_changed models deploy/models.sha256")" \
      || die "Could not check the uploaded models. Run ./prod.sh release again."
    [[ -z "$changed" ]] || die "Still different on the server after the upload: ${changed//$'\n'/, }"
  fi
  for i in "${!steps[@]}"; do
    line="${steps[$i]}"
    echo; echo "== Step $((i + 1)) of ${#steps[@]}: ${line#*$'\t'}"
    read -ra words <<< "${line#*$'\t'}"
    if [[ "${words[0]}" == pc ]]; then
      [[ -n "${LOCK_PID:-}" ]] || hold_server_lock
      env DATABASE_URL="$url" EXPECTED_DATABASE="$LIVE_DB" "${words[@]:1}" < /dev/null || step_failed "$line"
      changed="$(models_changed data_pipeline/data deploy/models.sha256)"
      [[ -z "$changed" ]] || die "That step rewrote ${changed//$'\n'/, }: live has the file from before it. Stopped here."
    else
      drop_server_lock
      ssh -t -S "$SOCKET" "$PROD_SSH" "cd '$PROD_DIR/deploy' && sudo ./run_job.sh ${words[1]}" || step_failed "$line"
    fi
    on_server "printf '%s\\n' $(printf '%q' "$line") >> '$PROD_DIR/release-steps.done'" \
      || die "The step finished but could not be recorded: the next release will run it again."
  done
  drop_server_lock
  echo; echo "Released ${sha:0:12}. The site's pages are cached: allow 5 minutes."
  compare_with_local "$url"
}
step_failed() {
  die "
FAILED: ${1#*$'\t'}
Nothing after it ran. Once fixed, run ./prod.sh release again: it carries on from this step."
}

cmd="${1:-}"; shift || true
case "$cmd" in
  release)
    release
    ;;
  record-models)
    # shellcheck source=deploy/release_lib.sh
    source deploy/release_lib.sh
    record_models data_pipeline/data deploy/models.sha256
    git --no-pager diff --stat -- deploy/models.sha256
    ;;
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
    sed -n '2,14p' "$0"; exit 1
    ;;
esac
