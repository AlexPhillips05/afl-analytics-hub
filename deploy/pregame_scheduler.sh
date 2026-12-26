#!/usr/bin/env bash
# Each morning (btp-pregame-scheduler.timer, 6am): refresh the fixture (start times can move during the week), then
# set a one-off systemd timer for `run_job.sh pregame` before each of today's first bounces (data_pipeline/
# pregame_times.py decides the times). Re-running is safe: a run already scheduled is skipped.
# If only the refresh fails (e.g. an AFL API error), pregame_times.py still runs on the fixture already stored, the
# timers are set from it, and the job then ends with a /fail ping so the developer is told. The container command
# exits 3 for "refresh failed, schedule worked"; any other non-zero exit fails the job at once, as before.
#   sudo ./pregame_scheduler.sh                                     # today's games
#   sudo ./pregame_scheduler.sh --fake-starts 2027-03-05T16:40:00+08:00,...   # testing: these start times instead
set -Eeuo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/job_lib.sh
source "$DIR/job_lib.sh"
job_start pregame-scheduler
# `|| status=$?` keeps the ERR trap quiet here; the failure ping is sent explicitly below, exactly once.
status=0
pipeline_run bash -c 'rc=0
{ Rscript data_pipeline/fetch_fixture.R && python data_pipeline/load_fixture.py; } || rc=$?
if [ "$rc" -ne 0 ]; then echo "Fixture refresh failed: scheduled from the stored fixture"; fi
python data_pipeline/pregame_times.py "$@" || exit $?
[ "$rc" -eq 0 ] || exit 3' _ "$@" || status=$?
if [[ $status -ne 0 && $status -ne 3 ]]; then
  log_tail
  hc_ping /fail "$LOG.tail"
  exit "$status"
fi
while IFS=$'\t' read -r _ unit calendar; do
  if systemctl cat "$unit.timer" > /dev/null 2>&1; then
    echo "already scheduled: $unit ($calendar)" | tee -a "$LOG"
    continue
  fi
  systemd-run --unit="$unit" --description="Behind the Posts pre-game run ($calendar)" \
    --on-calendar="$calendar" --timer-property=AccuracySec=1s \
    -p Type=oneshot -p TimeoutStartSec=2h \
    "$DIR/run_job.sh" pregame 2>&1 | tee -a "$LOG"
done < <(grep -P '^PREGAME\t' "$LOG" || true)
if [[ $status -ne 0 ]]; then   # the refresh failed: timers are set, but tell the developer
  echo "Pre-game timers set from the stored fixture; failing the job because the fixture refresh failed." | tee -a "$LOG"
  log_tail
  hc_ping /fail "$LOG.tail"
  exit 1
fi
job_ok
