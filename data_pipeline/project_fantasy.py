"""Project AFL Fantasy scores (source "live") for the next round's fixtures still to start.

Before team sheets: each club's 23 listed players most likely to play by the chance-of-playing model ("expected"; a
club without a list: its players from its last 3 games). After Thursday's extended squads and
Friday's final teams (fetch_lineups.R): the named players with their named positions and statuses. A player no longer
named loses their row. Rows are rewritten on every run until their fixture starts, then never changed.

With the season model in use, each projection also takes a share of what that model adds to the player's season average
(fantasy_projection.season_model.next_game_shift). The new-player model is used only when it passed its own next-game
check (Calibration.new_players_next). Last, a player with a game this season moves a little towards his average so far
(fantasy_projection.in_season, Calibration.in_season_next).

Once a team sheet is out, the chances of playing it gives go to fantasy_named_chances for the Classic squad page: the
sheet's own round and, when adopted (Calibration.after_sheet), the club's rounds after it.

Usage (from the repo root, data_pipeline venv active; run by update_round.sh and update_lineups.sh):
    python data_pipeline/project_fantasy.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

import pandas as pd

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth, read_latest_position_map
from db.fantasy_projections import read_remaining_schedule
from db.injuries import read_injury_reports
from db.fantasy import (read_fixture_ids, read_next_round_fixtures, read_raw_lineups, read_top_estimates,
                        upsert_players, write_live_estimates,
                        write_named_chances)
from db.player_matches import read_player_matches
from fantasy.artifact import load
from fantasy.estimates import LIVE, build_estimates
from fantasy.features import build_features
from fantasy.load import combine, games_frame, upcoming_frame
from fantasy.ramp import RAMP_PATH, apply_ramp, load_ramp, ramp_buckets
from fantasy.ranges import apply_ranges, load_ranges
from fantasy.roster import build_roster, lineup_frame, named_chances, sheet_games
from fantasy_projection.after_sheet import chances_after_sheet
from fantasy_projection.calibration import LIVE_PATH, adjustment, load as load_calibration
from fantasy_projection.expected import expected_players
from fantasy_projection.in_season import InSeason, row_multipliers, so_far
from fantasy_projection.injury_effect import injury_input
from fantasy_projection.level import players_per_club
from fantasy_projection.live import live_inputs, new_player_projection
from fantasy_projection.low_minutes import low_minutes_games
from fantasy_projection.new_players import next_game_multipliers as new_player_multipliers
from fantasy_projection.season_model import next_game_multipliers, next_game_shift
from train_fantasy import MODEL_PATH


def in_season_now(expected_score, rows: pd.DataFrame, history: pd.DataFrame, s: InSeason):
    """The in-season step's multiplier per row of one upcoming round. `history`: every game played so far."""
    form = so_far(history, low_minutes_games(history), int(rows["season"].iloc[0])).reindex(rows["player_id"])
    return row_multipliers(expected_score, rows, form, s)


def _weeks_after(conn, cal, history, roster, lineups, lists, dob, season, injuries, new):
    """A function giving every listed player's chances for the rounds after his club's team sheet (after_sheet.py), or
    None when they aren't adopted. `history`: every played game. `new`: the new-player model where next-game projections
    use it; otherwise it is loaded here when the weekly projection does, as these chances stand in for that one's."""
    if not getattr(cal, "after_sheet", False):
        return None

    def later() -> pd.DataFrame:
        newcomers = new if new is not None else new_player_projection(conn, cal, history, season)
        out = chances_after_sheet(cal.availability, history, lists, dob, season, sheet_games(roster, lineups, history),
                                  read_remaining_schedule(conn, season), injuries, newcomers,
                                  players_per_club(season))
        # A club can play twice in a round: its first game counts.
        out = out.sort_values("h", kind="stable").drop_duplicates(["round_number", "player_id"]).assign(season=season)
        return out[["season", "round_number", "team", "player_id", "chance", "sheet_round"]]
    return later


def _store_named_chances(conn, roster, lineups, later=None) -> None:
    """Only the Classic squad page reads them, so an error is reported and the rest of the run carries on. `later`:
    _weeks_after()."""
    try:
        sheet = named_chances(roster, lineups).assign(sheet_round=lambda d: d["round_number"])
        if later is not None and len(sheet):
            try:
                write_named_chances(conn, pd.concat([sheet, later()], ignore_index=True))
                return
            except Exception as e:  # noqa: BLE001  (the sheets themselves still count)
                conn.rollback()
                print(f"Warning: no chances for the weeks after the team sheets ({type(e).__name__}: {e})",
                      file=sys.stderr)
        write_named_chances(conn, sheet)
    except Exception as e:  # noqa: BLE001  (they must never stop the projections, tips or ladder)
        conn.rollback()
        print(f"Warning: team sheet chances weren't stored ({type(e).__name__}: {e})", file=sys.stderr)


def main() -> int:
    try:
        model = load(MODEL_PATH)
    except FileNotFoundError as e:
        print(e, file=sys.stderr)
        return 1
    now = datetime.now(timezone.utc)
    with closing(connect()) as conn:
        fixtures = read_next_round_fixtures(conn, now)
        if fixtures.empty:
            print("No upcoming fixtures: nothing to project.")
            return 0
        open_ids = set(fixtures["fixture_id"])
        raw = read_raw_lineups(conn)
        lineups = lineup_frame(raw, read_fixture_ids(conn), open_ids)
        upsert_players(conn, raw[raw["provider_id"].isin(open_ids)])
        history = games_frame(read_player_matches(conn), {})
        season = int(fixtures["season"].iloc[0])
        teams = sorted(set(fixtures["home_team"]) | set(fixtures["away_team"]))
        expected, cal, new, later = None, None, None, None
        try:
            cal = load_calibration(LIVE_PATH)
        except FileNotFoundError:
            print("No season projection fit (replay_fantasy_season.py --fit): projecting each club's recent players "
                  "until team sheets are out.", file=sys.stderr)
        else:
            # The new-player model only if it passed its own next-game check; otherwise its tables aren't even read.
            if getattr(cal, "new_players_next", False):
                new = new_player_projection(conn, cal, history, season)
            injuries = injury_input(read_injury_reports(conn, season), now.date(), season,
                                    getattr(cal, "injury_table", None))
            lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
            expected = expected_players(history, lists, dob, season, now.date(), teams, cal.availability, injuries,
                                        read_latest_position_map(conn, season), new_players=new)
        roster = build_roster(history, fixtures, lineups, expected)
        if cal is not None:
            later = _weeks_after(conn, cal, history, roster, lineups, lists, dob, season, injuries, new)
        f = build_features(combine(history, upcoming_frame(roster)), model.settings)
        rows = f[~f["played"].astype(bool)]
        if rows.empty:
            print(f"Warning: no players to project for {len(open_ids)} open fixtures; existing live rows left as "
                  "they are.", file=sys.stderr)
            return 0
        rows = rows.assign(fixture_id=rows["game_key"])
        preds = model.predict(rows)
        ramp = load_ramp()
        if not RAMP_PATH.exists():
            print("No ramp-up fit (data/fantasy_ramp.joblib): run fit_fantasy_ramp.py; projecting without it.",
                  file=sys.stderr)
        preds = apply_ramp(preds, ramp.multipliers(ramp_buckets(f).loc[rows.index]))
        blended = cal is not None and getattr(cal, "season_model", False)
        if blended:
            inputs = live_inputs(conn, model, cal, history, season, now.date(), ramp, new)
            shift = next_game_shift(inputs.players, adjustment(cal), season)
            preds = apply_ramp(preds, next_game_multipliers(preds["expected_score"], rows["player_id"], shift))
        if new is not None:
            played = history.groupby("player_id").size()
            players = pd.DataFrame({"new_average": rows["player_id"].map(new.rows["average"]).astype(float),
                                    "career_games": rows["player_id"].map(played).fillna(0)})
            preds = apply_ramp(preds, new_player_multipliers(preds["expected_score"], players, new.settings.k_average,
                                                             season))
        in_season = getattr(cal, "in_season_next", None)         # None too without a calibration file
        if in_season is not None:
            preds = apply_ramp(preds, in_season_now(preds["expected_score"], rows, history, in_season))
        ranges = load_ranges()
        if ranges is None:
            print("No range fit (data/fantasy_ranges.joblib): run fit_fantasy_ranges.py; using the simulated ranges.",
                  file=sys.stderr)
        else:
            preds = apply_ranges(preds, ranges)
        version = (model.version + ("+ramp" if ramp.adopted else "") + ("+season" if blended else "")
                   + ("+new" if new is not None else "") + ("+in-season" if in_season is not None else "")
                   + ("+ranges" if ranges is not None and ranges.adopted else ""))
        written, deleted = write_live_estimates(conn, build_estimates(rows, preds, LIVE, version), open_ids, now)
        _store_named_chances(conn, roster, lineups, later)
        top = read_top_estimates(conn, open_ids)
    named = sorted(set(lineups["team"])) if len(lineups) else []
    first = fixtures.iloc[0]
    print(f"{first['season']} round {first['round_number']}: {len(fixtures)} fixtures, {written} rows written, "
          f"{deleted} removed ({version}); team sheets for {len(named)} clubs"
          + ("" if named else " (none yet: projecting each club's listed players most likely to play)"))
    for rank, (given, surname, status, score, p10, p90) in enumerate(top, start=1):
        print(f"  {rank:>2}. {given} {surname:<20} {score:5.1f} ({p10:.0f}-{p90:.0f}) {status}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
