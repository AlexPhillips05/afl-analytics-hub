#!/usr/bin/env bash
# Run one pipeline job in the pipeline container, under the server-wide lock, with Healthchecks pings (/start, then
# success or /fail with the log tail). Started by the btp-* timers; by hand: sudo ./run_job.sh <job> [command...]
#   update-round     ./update_round.sh       (Monday and Tuesday 8pm)
#   update-injuries  ./update_injuries.sh    (Wednesday 7pm)
#   update-lineups   ./update_lineups.sh     (Thursday and Friday 5pm)
#   pregame          ./update_lineups.sh     (50 minutes before each first bounce; set by pregame_scheduler.sh)
# A command after the job replaces its default (tests, one-offs), still under the job's lock and pings, e.g.
#   sudo ./run_job.sh update-round ./update_round.sh --full
set -Eeuo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
job="${1:?usage: run_job.sh <job> [command...]}"
shift
if [[ $# -gt 0 ]]; then
  cmd=("$@")
else
  case "$job" in
    update-round) cmd=(./update_round.sh) ;;
    update-injuries) cmd=(./update_injuries.sh) ;;
    update-lineups | pregame) cmd=(./update_lineups.sh) ;;
    *) echo "unknown job: $job (update-round, update-injuries, update-lineups, pregame)" >&2; exit 2 ;;
  esac
fi
# A pre-game run waits at most 40 minutes for the lock: it runs 50 minutes before the bounce, and is no use once
# the tip locks. (Other jobs use job_lib.sh's default.)
[[ "$job" != pregame ]] || export LOCK_WAIT=2400
# shellcheck source=deploy/job_lib.sh
source "$DIR/job_lib.sh"
job_start "$job"
echo "== $job: ${cmd[*]} ($(date '+%a %d %b %H:%M %Z'))" | tee -a "$LOG"
pipeline_run "${cmd[@]}"
job_ok
