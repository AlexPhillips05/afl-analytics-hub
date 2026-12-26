# shellcheck shell=bash
# Shared by run_job.sh and pregame_scheduler.sh (source it after setting DIR to deploy/): the server-wide pipeline
# lock, Healthchecks pings and the pipeline container. Callers use `set -Eeuo pipefail`, so the ERR trap below fires
# on any failure, inside functions too.
ENV_FILE="${BTP_ENV_FILE:-$DIR/.env}"
LOCK="${BTP_LOCK:-$DIR/../pipeline.lock}"   # /srv/behindtheposts/pipeline.lock; ./prod.sh run holds it too
LOCK_WAIT="${LOCK_WAIT:-7200}"               # seconds a job waits for a running one (2 h default; the caller may lower it)
# Export only the Healthchecks URLs from the env file (it is not sourced: that would export every secret to child
# processes and break on an unfilled placeholder). Values are never printed.
if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    if [[ "$line" =~ ^(HC_[A-Z_]+_URL)=(.*)$ ]]; then export "${BASH_REMATCH[1]}=${BASH_REMATCH[2]}"; fi
  done < "$ENV_FILE"
fi

# HC_<JOB>_URL for a job name: update-round -> HC_UPDATE_ROUND_URL (empty if unset: then no pings)
hc_url() {
  local var
  var="HC_$(printf '%s' "$1" | tr 'a-z-' 'A-Z_')_URL"
  printf '%s' "${!var:-}"
}

hc_ping() {   # hc_ping <suffix> [body file]
  [[ -n "${HC:-}" ]] || return 0
  curl -fsS -m 10 --retry 3 ${2:+--data-binary "@$2"} "$HC$1" > /dev/null || true
}

log_tail() { tail -n 200 "$LOG" > "$LOG.tail"; }

# job_start <job>: ping URL, log file and traps; waits for the lock, then pings /start.
job_start() {
  HC="$(hc_url "$1")"
  LOG="$(mktemp)"
  trap 'log_tail; hc_ping /fail "$LOG.tail"' ERR
  trap 'rm -f "$LOG" "$LOG.tail"' EXIT
  exec 9>> "$LOCK"
  if ! flock -n 9; then
    echo "Waiting for the running pipeline job to finish (lock $LOCK)..." | tee -a "$LOG"
    flock -w "$LOCK_WAIT" 9
  fi
  hc_ping /start
}

# pipeline_run <command...>: run it in a fresh pipeline container; output to the journal and the log.
pipeline_run() {
  docker compose -f "$DIR/compose.yml" --profile tools run --rm -T pipeline "$@" 2>&1 | tee -a "$LOG"
}

job_ok() { log_tail; hc_ping "" "$LOG.tail"; }
