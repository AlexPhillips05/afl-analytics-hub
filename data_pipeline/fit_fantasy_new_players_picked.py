"""Chance of playing for a new player who has just been picked: the one test (spec
2027-01-02-fantasy-in-season-projections, part 5; the step is new_players.new_player_chance). The boost is chosen on
2018, 2019 and 2021, then every listed player's chances at every as-of point of 2022-2026 are scored once, with the step
against without it. Writes data/fantasy_new_players_picked.json; if all four pass marks hold, the boost is saved in the
replay's calibration (the next replay carries it to live). Run it once (~2 min).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_new_players_picked.py --check   # rehearsal on shuffled results: writes nothing
    python data_pipeline/fit_fantasy_new_players_picked.py
"""
import json
import sys
from contextlib import closing
from dataclasses import replace
from datetime import date

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.injuries import read_injury_reports
from db.player_matches import read_player_matches
from fantasy.load import games_frame
from fantasy_projection.availability import (AvailabilityModel, _clustered, _row_loss, as_of_points, chances_for,
                                             club_games, player_states, training_frame)
from fantasy_projection.calibration import FIT_PATH, load, save
from fantasy_projection.injury_effect import injury_input
from fantasy_projection.level import players_per_club
from fantasy_projection.live import read_new_player_data
from fantasy_projection.new_players import NewPlayers, just_picked, project, with_shares
from fantasy_projection.replay import REPLAY_SEASONS, season_schedule
from fantasy_projection.season import schedule_team_games
from fit_fantasy_after_sheet import season_rows
from fit_fantasy_availability import fitted

REPORT_PATH = FIT_PATH.parent / "fantasy_new_players_picked.json"
CHOICE, FIRST_FIT = (2018, 2019, 2021), 2013
BOOSTS, TIE = (0.0, 0.3, 0.6, 0.9, 1.2, 1.5), 0.0002
AHEAD = 6                                   # the log-loss marks and the choice: 1st to 6th next games
CELLS, TOLERANCE = (1, 2, 3, 4), 0.05
SHEET_CELLS = (2, 3, 4)
GAME_BANDS = (("1", 1, 1), ("2-3", 2, 3), ("4-6", 4, 6), ("7+", 7, 99))
JOBS = 4
NOTES = ("No injury list in the choice seasons: there is none before 2020",
         "Choice seasons use a chance-of-playing model fitted on the seasons before each; the test uses the one in "
         "use, fitted to 2021",
         "The injury table was fitted on 2020-2023, which overlaps the test; both sides use it",
         "A picked player on the injury list keeps the list's chance on both sides, as live",
         "After a sheet: 'named' means he played the sheet's round (past team sheets aren't stored)",
         "A player who joined during the season counts as not new on both sides, so mid-season draftees aren't tested")


def smallest_best(losses: dict[float, float]) -> float:
    """The boost with the lowest log loss; within TIE of it, the smallest."""
    return min(b for b, loss in losses.items() if loss <= min(losses.values()) + TIE)


def with_boost(new: NewPlayers, boost: float | None) -> NewPlayers:
    return replace(new, settings=replace(new.settings, picked_boost=boost))


def point_rows(season, games, lists, dob, model, new, boosts, reports=None, table=None) -> pd.DataFrame:
    """Every listed player x as-of point x home-and-away game his club has left: `old` (his chance as live now), one
    column per boost, and whether he played."""
    played = set(zip(games["game_key"], games["player_id"]))
    places, parts = players_per_club(season), []
    for _, as_of in as_of_points(club_games(games), season):
        ahead = schedule_team_games(season_schedule(games, season, as_of, {}))
        injuries = None if reports is None else injury_input(reports, as_of, season, table)
        states = player_states(games[games["date"] <= as_of], lists, dob, season, as_of, model.half_life)
        runs = {name: chances_for(model, with_shares(states, with_boost(new, b)), ahead, injuries, places)
                for name, b in [("old", None), *((f"boost_{b}", b) for b in boosts)]}
        out = runs["old"][["player_id", "game_key", "h"]].reset_index(drop=True)
        for name, r in runs.items():
            if not r[["player_id", "game_key"]].reset_index(drop=True).equals(out[["player_id", "game_key"]]):
                raise ValueError(f"{season}: the rows of {name} are in another order")
            out[name] = r["chance"].to_numpy(float)
        flags = with_shares(states, new)
        flags = flags.assign(is_new=flags["new_share"].notna(), picked=just_picked(flags))
        parts.append(out.merge(flags[["player_id", "season_games", "is_new", "picked"]], on="player_id",
                               validate="many_to_one").assign(season=season, as_of=as_of))
    rows = pd.concat(parts, ignore_index=True)
    return rows.assign(played=[float(k in played) for k in zip(rows["game_key"], rows["player_id"])])


def choice_rows(season, games, lists, dob, half_life, terms, fill, early, new) -> pd.DataFrame:
    """point_rows of a choice season's just-picked players, the model fitted on `early` (the seasons before it)."""
    model = AvailabilityModel(half_life, fitted(early, terms), terms, fill)
    rows = point_rows(season, games, lists, dob, model, new, BOOSTS)
    return rows[rows["picked"] & (rows["h"] <= AHEAD)]


def sheet_rows(season, games, lists, dob, cal, reports, new, boost) -> pd.DataFrame:
    """New players named in a side: the chance of their 2nd to 6th next games today (`before`), once the sheets are out
    (`after_now`) and the same with the step (`after`)."""
    now, then = (season_rows(season, games, lists, dob, cal, reports, with_boost(new, b)) for b in (None, boost))
    keys = ["as_of", "player_id", "game_key"]
    if not now[keys].equals(then[keys]):
        raise ValueError(f"{season}: the after-sheet rows are in another order")
    out = now.rename(columns={"old": "before", "new": "after_now"}).assign(after=then["new"])
    return out[out["named"] & out["player_id"].isin(new.rows.index)]


def games_left(rows: pd.DataFrame) -> dict:
    """New players: how far the chances' sum is from the games played, per player and as-of point."""
    each = rows[rows["is_new"]].groupby(["season", "as_of", "player_id"])[["old", "new", "played"]].sum().reset_index()
    old, new = ((each[c] - each["played"]).abs().to_numpy() for c in ("old", "new"))
    return {**_clustered(new - old, each["player_id"].to_numpy()), "old_miss": float(old.mean()),
            "new_miss": float(new.mean())}


def _loss(rows: pd.DataFrame) -> tuple[dict, np.ndarray]:
    y = rows["played"].to_numpy(float)
    old, new = (_row_loss(y, rows[c].to_numpy(float)) for c in ("old", "new"))
    return {**_clustered(new - old, rows["player_id"].to_numpy()), "old": float(old.mean()),
            "new": float(new.mean())}, new - old


def _means(rows: pd.DataFrame, columns=("old", "new")) -> dict:
    return {"rows": len(rows), "actual": float(rows["played"].mean()), **{c: float(rows[c].mean()) for c in columns}}


def gate(rows: pd.DataFrame) -> dict:
    """The spec's pass marks. `better`: just-picked new players' log loss, games 1 to 6 ahead, by 2 SE (clustered by
    player); `calibrated`: their mean chance within TOLERANCE of how often they played in each of the 1st to 4th next
    games; `everyone`: all listed players' log loss, same games, no worse; `games_left`: new players' games-left error
    no worse by more than 1 SE."""
    near = rows[rows["h"] <= AHEAD]
    picked = near[near["picked"]]
    loss, diff = _loss(picked)
    everyone, _ = _loss(near)
    left = games_left(rows)
    cells = [{"h": int(h), "players": int(g["player_id"].nunique()), **_means(g)}
             for h, g in picked[picked["h"].isin(CELLS)].groupby("h")]
    out = {"log_loss": loss, "everyone": everyone, "games_left": left, "cells": cells,
           "per_season": {int(s): float(d) for s, d in pd.Series(diff).groupby(picked["season"].to_numpy()).mean(
               ).items()}}
    out["checks"] = {"better": bool(loss["diff"] < -2 * loss["se"]),
                     "calibrated": len(cells) == len(CELLS) and all(
                         abs(c["new"] - c["actual"]) <= TOLERANCE for c in cells),
                     "everyone": bool(everyone["diff"] <= 0),
                     "games_left": bool(left["diff"] <= left["se"])}
    out["passed"] = all(out["checks"].values())
    return out


def by_games(rows: pd.DataFrame) -> list[dict]:
    """Information only: just-picked players' next game by their games so far this season."""
    first = rows[rows["picked"] & (rows["h"] == 1)]
    bands = ((name, first[first["season_games"].between(lo, hi)]) for name, lo, hi in GAME_BANDS)
    return [{"games": name, **_means(g)} for name, g in bands if len(g)]


def sheet_table(rows: pd.DataFrame) -> list[dict]:
    """Information only: sheet_rows by games ahead."""
    return [{"h": int(h), **_means(g, ("before", "after_now", "after"))}
            for h, g in rows[rows["h"].isin(SHEET_CELLS)].groupby("h")]


def main() -> int:
    if sys.argv[1:] not in ([], ["--check"]):       # a mistyped flag must not start the real test
        print("Usage: fit_fantasy_new_players_picked.py [--check]", file=sys.stderr)
        return 1
    check = "--check" in sys.argv
    if REPORT_PATH.exists() and not check:
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    cal = load(FIT_PATH)
    settings = getattr(cal, "new_players", None)
    if settings is None or getattr(settings, "picked_boost", None) is not None:
        print("The new-player model is off, or already has the boost: nothing to compare against.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), {})
        lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
        reports = read_injury_reports(conn)
        data = read_new_player_data(conn, games, lists, dob)
    missing = [s for s in REPLAY_SEASONS if not (reports["season"] == s).any()]
    if cal.injury_table is None or missing:         # live uses the list: without it this would test something else
        print(f"No injury table, or no injury list for {missing}: load them first.", file=sys.stderr)
        return 1
    model, seasons = cal.availability, (*CHOICE, *REPLAY_SEASONS)
    until = {s: games[games["season"] <= s] for s in range(FIRST_FIT, max(seasons) + 1)}

    def each(function, which, *args):
        """function(season, its games, ...) for each season, JOBS at a time; `args` are functions of the season."""
        return Parallel(n_jobs=JOBS)(delayed(function)(s, until[s], lists, dob, *(a(s) for a in args)) for s in which)

    new = dict(zip(seasons, Parallel(n_jobs=JOBS)(delayed(project)(data, s, settings) for s in seasons)))
    empty = [s for s, m in new.items() if m.rows.empty]
    if empty:
        raise ValueError(f"The new-player model projects no one for {empty}: check its data")

    before = tuple(range(FIRST_FIT, max(CHOICE)))
    frames = dict(zip(before, Parallel(n_jobs=JOBS)(
        delayed(training_frame)(until[s], lists, dob, (s,), model.half_life) for s in before)))
    early = pd.concat(each(choice_rows, CHOICE, lambda s: model.half_life, lambda s: model.terms, lambda s: model.fill,
                           lambda s: pd.concat([f for y, f in frames.items() if y < s], ignore_index=True),
                           lambda s: new[s]), ignore_index=True)
    y = early["played"].to_numpy(float)
    choice = {b: float(_row_loss(y, early[f"boost_{b}"].to_numpy(float)).mean()) for b in BOOSTS}
    boost = smallest_best(choice)
    chosen = early.rename(columns={f"boost_{boost}": "new"})
    print(f"Chosen on {CHOICE} (real results, {len(early)} rows): boost {boost}")

    rows = pd.concat(each(point_rows, REPLAY_SEASONS, lambda s: model, lambda s: new[s], lambda s: (boost,),
                          lambda s: reports, lambda s: cal.injury_table), ignore_index=True)
    rows = rows.rename(columns={f"boost_{boost}": "new"})
    sheets = pd.concat(each(sheet_rows, REPLAY_SEASONS, lambda s: cal, lambda s: reports, lambda s: new[s],
                            lambda s: boost), ignore_index=True)
    if check:                     # what happened is dealt out at random: the run works the same but shows nothing real
        # The sheets draw from every row too: shuffled among themselves they would show how often new players played.
        for frame in (rows, sheets):
            frame["played"] = np.random.default_rng(0).permutation(rows["played"].to_numpy())[:len(frame)]

    result = gate(rows)
    report = {"run": date.today().isoformat(), "choice_seasons": list(CHOICE), "test": list(REPLAY_SEASONS),
              "fitted_on": cal.fitted_on, "notes": list(NOTES), "boost": boost,
              "choice": {"log_loss": {str(b): v for b, v in choice.items()},
                         "now": float(_row_loss(y, early["old"].to_numpy(float)).mean()),
                         "cells": [{"h": int(h), **_means(g)} for h, g in chosen.groupby("h")]},
              **result, "information_only": {"by_games_this_season": by_games(rows),
                                             "named_on_a_sheet": sheet_table(sheets)}}
    text = json.dumps(report, indent=2, default=float)      # before the rehearsal stops, so it covers this too
    print(text)
    if check:
        print("Rehearsal finished: nothing written. The numbers above, apart from the choice's, are meaningless.")
        return 0
    REPORT_PATH.write_text(text)
    if result["passed"]:
        cal = load(FIT_PATH)      # again: another script may have saved its own setting to it since
        cal.new_players = replace(cal.new_players, picked_boost=boost)
        save(cal, FIT_PATH)
    print(f"Boost for a new player just picked: {'ADOPTED' if result['passed'] else 'NOT ADOPTED (nothing changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
