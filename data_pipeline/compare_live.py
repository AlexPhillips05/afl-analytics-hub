"""Compare the live database's current projections with the local ones, after a release (run by ./prod.sh release).

Small differences are normal: simulations differ slightly between machines, and live may have a newer injury list.
Only reads. Needs LIVE_DATABASE_URL and LOCAL_DATABASE_URL.
"""
import os
from contextlib import closing
from dataclasses import dataclass

import psycopg2

SHOWN = 5   # differences listed per measure


@dataclass(frozen=True)
class Measure:
    label: str
    tolerance: float   # a bigger gap is worth a look
    fmt: str
    table: str         # its latest live point (season, after_round) is compared; None: upcoming games
    sql: str           # rows of key, name, value


MEASURES = (
    Measure("Fantasy season averages", 1.5, "{:.1f}", "fantasy_season_projections", """
        SELECT p.player_id, pl.given_name || ' ' || pl.surname, p.expected_season_avg
        FROM fantasy_season_projections p JOIN players pl ON pl.id = p.player_id
        WHERE p.source = 'live' AND p.season = %s AND p.after_round = %s AND p.expected_season_avg IS NOT NULL"""),
    Measure("Ladder: expected wins", 0.5, "{:.1f}", "ladder_projections", """
        SELECT t.name, t.name, p.expected_wins
        FROM ladder_projections p JOIN teams t ON t.id = p.team_id
        WHERE p.source = 'live' AND p.season = %s AND p.after_round = %s"""),
    Measure("Ladder: flag chance", 0.03, "{:.0%}", "finals_projections", """
        SELECT t.name, t.name, p.p_premier
        FROM finals_projections p JOIN teams t ON t.id = p.team_id
        WHERE p.source = 'live' AND p.season = %s AND p.after_round = %s"""),
    Measure("Tips: home win chance", 0.05, "{:.0%}", None, """
        SELECT f.id, f.round_name || ': ' || h.name || ' v ' || a.name, p.home_win_prob
        FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
        JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
        WHERE p.source = 'live' AND p.locked_at IS NULL"""),
)


def latest_point(cur, table: str):
    cur.execute(f"SELECT season, after_round FROM {table} WHERE source = 'live' ORDER BY 1 DESC, 2 DESC LIMIT 1")
    return cur.fetchone()


def read(conn, measure: Measure) -> tuple[tuple | None, dict[str, tuple[str, float]]]:
    """(the point compared, {key: (name, value)})."""
    with conn.cursor() as cur:
        point = latest_point(cur, measure.table) if measure.table else None
        if measure.table and point is None:
            return None, {}
        cur.execute(measure.sql, point)
        return point, {key: (name.replace("Footscray", "Western Bulldogs"), float(value)) for key, name, value in cur}


def compare(measure: Measure, live: tuple, local: tuple) -> tuple[bool, list[str]]:
    """(nothing to look at, lines to print) for one measure's two `read` results."""
    (live_point, live_rows), (local_point, local_rows) = live, local
    if not live_rows and not local_rows:
        return True, [f"{measure.label}: none on either side"]
    if live_point != local_point:
        def say(point):
            return f"{point[0]} after round {point[1]}" if point else "nothing"
        return False, [f"{measure.label}: not comparable: live has {say(live_point)}, local {say(local_point)}"]
    both = live_rows.keys() & local_rows.keys()
    only_live, only_local = len(live_rows.keys() - both), len(local_rows.keys() - both)
    gaps = sorted(((live_rows[k][1] - local_rows[k][1], k) for k in both), key=lambda g: -abs(g[0]))
    far = [g for g in gaps if abs(g[0]) > measure.tolerance]
    show = measure.fmt.format
    line = f"{measure.label}: {len(both)} compared, {len(far)} more than {show(measure.tolerance)} apart"
    if gaps:
        line += f" (biggest {show(abs(gaps[0][0]))})"
    if only_live or only_local:
        line += f"; only on live {only_live}, only on local {only_local}"
    lines = [line]
    for _, key in far[:SHOWN]:
        lines.append(f"    {live_rows[key][0]}: live {show(live_rows[key][1])}, local {show(local_rows[key][1])}")
    if len(far) > SHOWN:
        lines.append(f"    and {len(far) - SHOWN} more")
    return not far and not only_live and not only_local, lines


def main() -> None:
    with (closing(psycopg2.connect(os.environ["LIVE_DATABASE_URL"])) as live,
          closing(psycopg2.connect(os.environ["LOCAL_DATABASE_URL"])) as local):
        live.set_session(readonly=True)
        local.set_session(readonly=True)
        print("== Live against your local database")
        same = True
        for measure in MEASURES:
            fine, lines = compare(measure, read(live, measure), read(local, measure))
            same = same and fine
            print("\n".join(lines))
        print("Live matches local." if same else
              "Some differ. A newer injury list or results on live explain a few; many, or big ones, are worth a look.")


if __name__ == "__main__":
    main()
