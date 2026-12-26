"""Today's pre-game runs: when to refresh the team sheets and re-tip before each first bounce.

Run every morning by deploy/pregame_scheduler.sh on the server (inside the pipeline container). Prints one line per
run, "PREGAME<TAB>unit<TAB>calendar", which the scheduler turns into a one-off systemd timer for
`run_job.sh pregame` (update_lineups.sh): one run per distinct start time of today's games (the Perth date),
PREGAME_MINUTES before it, skipping runs already past. Late changes come about 60 minutes before the bounce
(fetch_lineups.R), so the run comes after them; once a game starts its tip is locked and never changes anyway.
Unconfirmed start times (the AFL's provisional dates) and played games are skipped.

    python data_pipeline/pregame_times.py                         # today's games from the fixtures table
    python data_pipeline/pregame_times.py --fake-starts 2027-03-05T16:40:00+08:00,2027-03-05T19:10
                                                                  # testing: these starts instead (naive = Perth)
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

PERTH = ZoneInfo("Australia/Perth")
PREGAME_MINUTES = 50


def pregame_runs(starts: list[datetime], now: datetime, minutes: int = PREGAME_MINUTES) -> list[datetime]:
    """One run per distinct start time today (Perth date of `now`), `minutes` before it, still in the future."""
    today = now.astimezone(PERTH).date()
    runs = {s - timedelta(minutes=minutes) for s in starts if s.astimezone(PERTH).date() == today}
    return sorted(r for r in runs if r > now)


def unit_name(run: datetime) -> str:
    return f"btp-pregame-{run.astimezone(PERTH):%Y%m%d-%H%M}"


def calendar_spec(run: datetime) -> str:
    """systemd OnCalendar value for a one-off run."""
    return f"{run.astimezone(PERTH):%Y-%m-%d %H:%M:%S} Australia/Perth"


def todays_starts(conn, today: date) -> list[datetime]:
    """Start times of unplayed, time-confirmed fixtures on `today` (Perth date)."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT start_time FROM fixtures WHERE time_confirmed AND match_id IS NULL "
            "AND (start_time AT TIME ZONE 'Australia/Perth')::date = %s",
            (today,),
        )
        return [row[0] for row in cur.fetchall()]


def _parse_start(text: str) -> datetime:
    start = datetime.fromisoformat(text.strip())
    return start if start.tzinfo else start.replace(tzinfo=PERTH)


def main(argv: list[str] | None = None, now: datetime | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--fake-starts", help="comma-separated ISO start times to use instead of the fixtures table")
    args = parser.parse_args(argv)
    now = now or datetime.now(PERTH)
    if args.fake_starts:
        starts = [_parse_start(s) for s in args.fake_starts.split(",")]
    else:
        from db.connection import connect
        conn = connect()
        try:
            starts = todays_starts(conn, now.astimezone(PERTH).date())
        finally:
            conn.close()
    runs = pregame_runs(starts, now)
    for run in runs:
        print(f"PREGAME\t{unit_name(run)}\t{calendar_spec(run)}")
    print(f"{len(runs)} pre-game run(s) today")


if __name__ == "__main__":
    main()
