"""Chance of playing for a new player who has just been picked, taking the higher of the boost and the pull towards his
pre-season share: the one test (spec 2027-01-02-fantasy-in-season-projections, part 6; the step is
new_players.new_player_chance). Nothing is chosen, so every listed player's chances at every as-of point of 2022-2026 are
scored once, with the rule against without it: one more look at those seasons. Writes
data/fantasy_new_players_higher.json; if all four pass marks hold, the rule is saved in the replay's calibration (the
next replay carries it to live). Run it once.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_new_players_higher.py --check   # rehearsal on shuffled results: writes nothing
    python data_pipeline/fit_fantasy_new_players_higher.py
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
from fantasy_projection.availability import as_of_points, chances_for, club_games, player_states
from fantasy_projection.calibration import FIT_PATH, load, save
from fantasy_projection.injury_effect import injury_input
from fantasy_projection.level import players_per_club
from fantasy_projection.live import read_new_player_data
from fantasy_projection.new_players import NewPlayers, just_picked, project, with_shares
from fantasy_projection.replay import REPLAY_SEASONS, season_schedule
from fantasy_projection.season import schedule_team_games
from fit_fantasy_new_players_picked import _loss, _means, games_left

REPORT_PATH = FIT_PATH.parent / "fantasy_new_players_higher.json"
JOBS = 4
NOTES = ("Nothing is chosen: one fixed rule, tried once. This is one more look at 2022-2026",
         "The boost itself was adopted on these seasons, and this rule was suggested by 2018, 2019 and 2021",
         "The injury table was fitted on 2020-2023, which overlaps the test; both sides use it",
         "A picked player on the injury list keeps the list's chance on both sides, as live",
         "A player who joined during the season counts as not new on both sides, so mid-season draftees aren't tested")


def point_rows(season, games, lists, dob, model, new, reports=None, table=None) -> pd.DataFrame:
    """Every listed player x as-of point x home-and-away game his club has left: `old` (the boost alone, as live now),
    `new` (the higher of the two), and whether he played."""
    played = set(zip(games["game_key"], games["player_id"]))
    places, parts = players_per_club(season), []
    for _, as_of in as_of_points(club_games(games), season):
        ahead = schedule_team_games(season_schedule(games, season, as_of, {}))
        injuries = None if reports is None else injury_input(reports, as_of, season, table)
        states = player_states(games[games["date"] <= as_of], lists, dob, season, as_of, model.half_life)
        runs = {}
        for name, higher in (("old", False), ("new", True)):
            side = NewPlayers(new.rows, replace(new.settings, picked_higher=higher))
            runs[name] = chances_for(model, with_shares(states, side), ahead, injuries, places)
        out = runs["old"][["player_id", "game_key", "h"]].reset_index(drop=True)
        if not runs["new"][["player_id", "game_key"]].reset_index(drop=True).equals(out[["player_id", "game_key"]]):
            raise ValueError(f"{season}: the rows of the two runs are in another order")
        for name, r in runs.items():
            out[name] = r["chance"].to_numpy(float)
        flags = with_shares(states, new)
        flags = flags.assign(is_new=flags["new_share"].notna(), picked=just_picked(flags))
        parts.append(out.merge(flags[["player_id", "is_new", "picked"]], on="player_id", validate="many_to_one")
                     .assign(season=season, as_of=as_of))
    rows = pd.concat(parts, ignore_index=True)
    return rows.assign(played=[float(k in played) for k in zip(rows["game_key"], rows["player_id"])])


def gate(rows: pd.DataFrame) -> dict:
    """Spec Part 6. `better`: log loss of the picked players it raises, every game left, by 2 SE (clustered by player);
    `closer`: their mean chance is nearer to how often they played; `games_left`: new players' games-left error no worse
    by more than 1 SE; `everyone`: all listed players' log loss no worse."""
    raised = rows[rows["picked"] & (rows["new"] > rows["old"] + 1e-9)]
    loss, diff = _loss(raised)
    everyone, _ = _loss(rows)
    left, means = games_left(rows), _means(raised)
    checks = {"better": bool(loss["diff"] < -2 * loss["se"]),
              "closer": abs(means["new"] - means["actual"]) < abs(means["old"] - means["actual"]),
              "games_left": bool(left["diff"] <= left["se"]), "everyone": bool(everyone["diff"] <= 0)}
    return {"log_loss": loss, "raised": {"players": int(raised["player_id"].nunique()), **means}, "games_left": left,
            "everyone": everyone, "checks": checks, "passed": all(checks.values()),
            "per_season": {int(s): float(d) for s, d in pd.Series(diff).groupby(raised["season"].to_numpy()).mean(
                ).items()}}


def main() -> int:
    if sys.argv[1:] not in ([], ["--check"]):       # a mistyped flag must not start the real test
        print("Usage: fit_fantasy_new_players_higher.py [--check]", file=sys.stderr)
        return 1
    check = "--check" in sys.argv
    if REPORT_PATH.exists() and not check:
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    cal = load(FIT_PATH)
    settings = getattr(cal, "new_players", None)
    if getattr(settings, "picked_boost", None) is None or getattr(settings, "picked_higher", False):
        print("The boost isn't on, or the rule already is: nothing to compare against.", file=sys.stderr)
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
    new = dict(zip(REPLAY_SEASONS,
                   Parallel(n_jobs=JOBS)(delayed(project)(data, s, settings) for s in REPLAY_SEASONS)))
    empty = [s for s, m in new.items() if m.rows.empty]
    if empty:
        raise ValueError(f"The new-player model projects no one for {empty}: check its data")
    rows = pd.concat(Parallel(n_jobs=JOBS)(
        delayed(point_rows)(s, games[games["season"] <= s], lists, dob, cal.availability, new[s], reports,
                            cal.injury_table) for s in REPLAY_SEASONS), ignore_index=True)
    if check:                     # what happened is dealt out at random: the run works the same but shows nothing real
        rows["played"] = np.random.default_rng(0).permutation(rows["played"].to_numpy())

    result = gate(rows)
    report = {"run": date.today().isoformat(), "test": list(REPLAY_SEASONS), "fitted_on": cal.fitted_on,
              "notes": list(NOTES), **result}
    text = json.dumps(report, indent=2, default=float)      # before the rehearsal stops, so it covers this too
    print(text)
    if check:
        print("Rehearsal finished: nothing written. The numbers above are meaningless.")
        return 0
    REPORT_PATH.write_text(text)
    if result["passed"]:
        cal = load(FIT_PATH)      # again: another script may have saved its own setting to it since
        cal.new_players = replace(cal.new_players, picked_higher=True)
        save(cal, FIT_PATH)
    print(f"The higher of the two: {'ADOPTED' if result['passed'] else 'NOT ADOPTED (nothing changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
