"""Chances of playing after a team sheet: the one test (spec 2027-01-02-fantasy-in-season-projections, part 4). After
every round of 2022-2026, each listed player's 2nd to 6th next games: today's chance against the chance once the next
round's sides are known (after_sheet.py). Past team sheets aren't stored, so "named" means he played that game.
Writes data/fantasy_after_sheet.json; if both pass marks hold, it is switched on in the replay's calibration (the next
replay carries it to live). Run it once (~1 min).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_after_sheet.py --check   # rehearsal on shuffled results: writes nothing
    python data_pipeline/fit_fantasy_after_sheet.py
"""
import json
import sys
from contextlib import closing
from datetime import date
from typing import NamedTuple

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.injuries import read_injury_reports
from db.player_matches import read_player_matches
from fantasy.load import games_frame
from fantasy_projection.after_sheet import chances_after_sheet
from fantasy_projection.availability import (_clustered, _row_loss, as_of_points, chances_for, club_games,
                                             player_states)
from fantasy_projection.calibration import FIT_PATH, load, save
from fantasy_projection.injury_effect import injury_input
from fantasy_projection.level import players_per_club
from fantasy_projection.live import read_new_player_data
from fantasy_projection.new_players import project, with_shares
from fantasy_projection.replay import REPLAY_SEASONS, season_schedule
from fantasy_projection.season import schedule_team_games

REPORT_PATH = FIT_PATH.parent / "fantasy_after_sheet.json"
H, CELLS, TOLERANCE = range(2, 7), (2, 3, 4), 0.05
LIKELY = 0.5         # surprises(): today's chance of the sheet's own game that makes a player expected to play
JOBS = 4
NOTES = ("'named' means he played the sheet's round: past team sheets aren't stored",
         "The injury table was fitted on 2020-2023, which overlaps the test; both sides use it",
         "A club without a game in the round is left out of that point (a bye, or a postponed game first)",
         "Only games in later rounds are scored, not a postponed game or a second game in the sheet's round")


def cell_table(rows: pd.DataFrame) -> list[dict]:
    """Named or left out x the 2nd to 4th games: how often they played and the mean chance before and after."""
    return [{"named": bool(named), "h": int(h), "rows": len(g), "actual": float(g["played"].mean()),
             "old": float(g["old"].mean()), "new": float(g["new"].mean())}
            for (named, h), g in rows[rows["h"].isin(CELLS)].groupby(["named", "h"])]


def surprises(rows: pd.DataFrame) -> list[dict]:
    """Information only, not a pass mark: cell_table for the players the sheet says something new about: left out when
    today's chance of the sheet's own game was LIKELY or more, or named when it was less. (Most left out are long-term
    injured or never picked.)"""
    return cell_table(rows[rows["named"] != (rows["now_chance"] >= LIKELY)])


def gate(rows: pd.DataFrame) -> dict:
    """The spec's pass marks: log loss better by 2 SE (clustered by player), and for players named and left out the mean
    chance within TOLERANCE of how often they played, in each of the 2nd to 4th games."""
    y = rows["played"].to_numpy(float)
    old, new = (_row_loss(y, rows[c].to_numpy(float)) for c in ("old", "new"))
    loss = _clustered(new - old, rows["player_id"].to_numpy())
    cells = cell_table(rows)
    out = {"log_loss": {**loss, "old": float(old.mean()), "new": float(new.mean())}, "cells": cells,
           "per_season": {int(s): float(d) for s, d in pd.Series(new - old).groupby(rows["season"].to_numpy()).mean(
               ).items()}}
    out["checks"] = {"better": bool(loss["diff"] < -2 * loss["se"]),
                     "calibrated": len(cells) == 2 * len(CELLS) and all(
                         abs(c["new"] - c["actual"]) <= TOLERANCE for c in cells)}
    out["passed"] = all(out["checks"].values())
    return out


class Sheets(NamedTuple):
    sheet: pd.DataFrame       # who played the next round, as its team sheets
    after: pd.DataFrame       # chances_after_sheet(): every later game of the sheet's clubs
    history: pd.DataFrame     # games known before the round
    ahead: pd.DataFrame       # schedule_team_games() of what was left then, with each game's round and date
    injuries: object          # the injury list as it stood


def sheet_chances(season, after_round, as_of, games, clubs, lists, dob, cal, reports, new, places) -> Sheets | None:
    """The next round's sides after an as-of point and the chances worked out from them; None if no club's next game is
    in that round. `clubs`: club_games(games). Also used by build_classic_seasons.py --trades."""
    rounds = clubs.loc[clubs["season"] == season, "round_number"]
    history = games[games["date"] <= as_of]
    schedule = season_schedule(games, season, as_of, {})
    ahead = schedule_team_games(schedule).merge(schedule[["game_key", "round_number", "date"]], on="game_key")
    now = ahead[(ahead["h"] == 1) & (ahead["round_number"] == rounds[rounds > after_round].min())]
    if now.empty:
        return None
    # Only who played is taken from the sheet's round, never what he did in it.
    sheet = now.merge(games[["game_key", "team", "player_id"]], on=["game_key", "team"]).assign(chance=1.0)
    injuries = injury_input(reports, as_of, season, cal.injury_table)
    after = chances_after_sheet(cal.availability, history, lists, dob, season, sheet, schedule, injuries, new, places)
    return Sheets(sheet, after, history, ahead, injuries)


def season_rows(season, games, lists, dob, cal, reports, new) -> pd.DataFrame:
    """Each listed player's 2nd to 6th next games at every as-of point: his chance before the next round's sheets, and
    after them. A point's clubs are those whose next game is in that round: a club with a postponed game first has no
    sheet for the round yet."""
    played = set(zip(games["game_key"], games["player_id"]))
    clubs, places, parts = club_games(games), players_per_club(season), []
    for after_round, as_of in as_of_points(clubs, season):
        out = sheet_chances(season, after_round, as_of, games, clubs, lists, dob, cal, reports, new, places)
        if out is None:
            continue
        sheet, after, history, ahead, injuries = out
        states = player_states(history, lists, dob, season, as_of, cal.availability.half_life)
        before = chances_for(cal.availability, with_shares(states, new), ahead[["team", "game_key", "h"]], injuries,
                             places)
        after = after[after["h"].isin(H)].rename(columns={"chance": "new"})
        both = after.merge(before.rename(columns={"chance": "old"})[["player_id", "game_key", "h", "old"]],
                           on=["player_id", "game_key", "h"], validate="one_to_one")
        if len(both) != len(after):
            raise ValueError(f"{season} after {as_of:%Y-%m-%d}: games lost between the two")
        named = set(zip(sheet["team"], sheet["player_id"]))
        now_chance = before[before["h"] == 1].set_index("player_id")["chance"]      # of the sheet's own game
        parts.append(both.assign(
            season=season, as_of=as_of, now_chance=both["player_id"].map(now_chance),
            named=[k in named for k in zip(both["team"], both["player_id"])],
            played=[float(k in played) for k in zip(both["game_key"], both["player_id"])]))
    return pd.concat(parts, ignore_index=True)


def main() -> int:
    if sys.argv[1:] not in ([], ["--check"]):       # a mistyped flag must not start the real test
        print("Usage: fit_fantasy_after_sheet.py [--check]", file=sys.stderr)
        return 1
    check = "--check" in sys.argv
    if REPORT_PATH.exists() and not check:
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    cal = load(FIT_PATH)
    settings = getattr(cal, "new_players", None)
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), {})
        lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
        reports = read_injury_reports(conn)
        data = read_new_player_data(conn, games, lists, dob) if settings else None
    missing = [s for s in REPLAY_SEASONS if not (reports["season"] == s).any()]
    if cal.injury_table is None or missing:         # live uses the list: without it this would test something else
        print(f"No injury table, or no injury list for {missing}: load them first.", file=sys.stderr)
        return 1
    new = dict.fromkeys(REPLAY_SEASONS)
    if settings:
        new = dict(zip(REPLAY_SEASONS, Parallel(n_jobs=JOBS)(
            delayed(project)(data, s, settings) for s in REPLAY_SEASONS)))
        empty = [s for s, m in new.items() if m.rows.empty]
        if empty:
            raise ValueError(f"The new-player model projects no one for {empty}: check its data")
    rows = pd.concat(Parallel(n_jobs=JOBS)(
        delayed(season_rows)(s, games[games["season"] <= s], lists, dob, cal, reports, new[s])
        for s in REPLAY_SEASONS), ignore_index=True)
    if check:                     # what happened is dealt out at random: the run works the same but shows nothing real
        rows["played"] = np.random.default_rng(0).permutation(rows["played"].to_numpy())

    result = gate(rows)
    report = {"run": date.today().isoformat(), "test": list(REPLAY_SEASONS), "games_ahead": list(H),
              "fitted_on": cal.fitted_on, "notes": list(NOTES), **result,
              "information_only_surprises": surprises(rows)}
    text = json.dumps(report, indent=2, default=float)      # before the rehearsal stops, so it covers this too
    print(text)
    if check:
        print("Rehearsal finished: nothing written. The numbers above are meaningless.")
        return 0
    REPORT_PATH.write_text(text)
    if result["passed"]:
        cal = load(FIT_PATH)      # again: another script may have saved its own setting to it since
        cal.after_sheet = True
        save(cal, FIT_PATH)
    print(f"Chances after a team sheet: {'ADOPTED' if result['passed'] else 'NOT ADOPTED (nothing changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
