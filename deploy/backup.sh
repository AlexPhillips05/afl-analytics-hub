#!/usr/bin/env bash
# Nightly backup of the live database to Backblaze B2 (run by btp-backup.timer; --pre-migrate before migrations).
# Pings Healthchecks at start and end, and /fail with the log tail on any error.
set -euo pipefail
case "$#:${1:-}" in
  0:|1:--pre-migrate) ;;
  *) echo "usage: backup.sh [--pre-migrate]" >&2; exit 2 ;;
esac
export TZ=Australia/Perth   # the timer fires 03:00 AWST (19:00 UTC the day before); dates and weekday must be AWST
umask 077                     # the dump is a full copy of the database: owner-only in /tmp
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
set -a; source "$DIR/.env"; set +a
LOG="$(mktemp)"
dump=""
ping() { curl -fsS -m 10 --retry 3 ${2:+--data-binary "@$2"} "$HC_BACKUP_URL$1" > /dev/null || true; }
# ERR runs before EXIT, so /fail still reads $LOG; EXIT then removes the dump and the log on every run.
trap 'ping /fail "$LOG"' ERR
trap 'rm -f "${dump:-}" "$LOG"' EXIT
ping /start

kind=daily; name="btp-$(date +%F).dump"
[[ "${1:-}" == "--pre-migrate" ]] && { kind=pre-migrate; name="btp-$(date +%Y%m%d-%H%M%S).dump"; }
dump="/tmp/$name"
docker compose -f "$DIR/compose.yml" exec -T postgres pg_dump -Fc -U afl_user afl_analytics_live > "$dump" 2>>"$LOG"
rclone copyto "$dump" "b2:$B2_BUCKET/$kind/$name" 2>>"$LOG"
if [[ "$kind" == daily && "$(date +%u)" == 7 ]]; then
  rclone copyto "$dump" "b2:$B2_BUCKET/weekly/$name" 2>>"$LOG"
fi
rm -f "$dump"
# Exit 3 = directory not found (a prefix with no files yet); any other failure still fails the run.
rclone delete --b2-hard-delete --min-age 15d "b2:$B2_BUCKET/daily" 2>>"$LOG" || [[ $? -eq 3 ]]
rclone delete --b2-hard-delete --min-age 57d "b2:$B2_BUCKET/weekly" 2>>"$LOG" || [[ $? -eq 3 ]]
rclone delete --b2-hard-delete --min-age 31d "b2:$B2_BUCKET/pre-migrate" 2>>"$LOG" || [[ $? -eq 3 ]]
ping "" "$LOG"
