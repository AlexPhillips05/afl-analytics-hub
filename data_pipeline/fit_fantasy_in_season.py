"""The in-season step's one test (spec 2027-01-02-fantasy-in-season-projections, parts 1 to 3). Settings are chosen on
2018, 2019 and 2021, then scored once on 2022-2026 against what is live today: season averages on the walk-forward
projections saved by fit_fantasy_level.py (data/fantasy_level_rows.pkl) with the season and new-player models added,
next-game projections on the stored backtest (out-of-fold ones for the choice seasons, cached in
data/fantasy_in_season_oof.pkl). Also measures how far apart the two projections are. Writes
data/fantasy_in_season.json; what passes is switched on in the replay's calibration. Run it once.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_in_season.py --check   # rehearsal on shuffled results: writes nothing
    python data_pipeline/fit_fantasy_in_season.py
"""
import json
import sys
from contextlib import closing
from dataclasses import asdict
from datetime import date
from itertools import product

import joblib
import numpy as np
import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.player_matches import read_player_matches
from fantasy.artifact import load as load_model
from fantasy.features import build_features
from fantasy.load import games_frame, quarter_factor
from fantasy.ramp import load_ramp, ramp_buckets
from fantasy.ranges import load_ranges
from fantasy.training import oof_expected_scores, trainable
from fantasy_projection.availability import as_of_points, club_games
from fantasy_projection.calibration import FIT_PATH, load, save
from fantasy_projection.in_season import NEXT_LIMITS, InSeason, before_each, move, so_far
from fantasy_projection.in_season_gate import TIE, gaps, in_top, next_gate, pick, season_gate
from fantasy_projection.live import read_new_player_data
from fantasy_projection.low_minutes import low_minutes_games
from fantasy_projection.new_players import project
from fantasy_projection.new_players_gate import compare
from fantasy_projection.past_next_game import career_games, new_multipliers, season_multipliers, season_shift
from fantasy_projection.role_change import SKIP, reasons
from fantasy_projection.season_model import NEXT_SHARE
from fit_fantasy_new_players import average_rows, with_average
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

REPORT_PATH = FIT_PATH.parent / "fantasy_in_season.json"
ROWS_PATH = FIT_PATH.parent / "fantasy_level_rows.pkl"
OOF_PATH = FIT_PATH.parent / "fantasy_in_season_oof.pkl"
CHOICE, TEST = (2018, 2019, 2021), tuple(range(2022, 2027))
SHARES, KS = (0.0, 0.05, 0.10, 0.15, 0.20), (0.0, 1.0, 3.0)
GRID = [InSeason(0.0, 0.0), *(InSeason(s, k) for s, k in product(SHARES[1:], KS))]
WEIGHTS = (0.0, 0.1, 0.2, 0.3)
HOT_AGE, HOT_START = 24, 10.0         # this old and averaging this much over his projection: known to fade
FEWEST_AHEAD = 3                      # games a mean of his next five needs (late in a season there are fewer left)
JOBS = 4
NOTES = (
    "Scored: players with a full-length home-and-away game this season before the projection. The rest can't change: "
    "the step moves a projection towards this season's average, and nothing may change before a player's first game.",
    "Season rows are players with 3 or more games left; pre-season rows are never scored. Next-game rows leave out "
    "finals.",
    "Coverage is the share of scored next-game rows inside the 10-90% range, not of every row.",
    "next_five is the mean of his next five home-and-away games that season, this one included; it needs 3 or more.",
    "The 2022-2026 season rows come from per-game models refitted on the seasons before each one, not from the "
    "published replay's 2012-2021 model. The season projections in the gap tables and towards_season are the replay's.",
    "The season rows were saved before chance of playing v4 (fantasy_level_rows.pkl, 2026-12-30), so the games left "
    "are weighted by v2's chances.",
    "The live design (season model, new-player model) and this idea both came from looking at 2022-2026: a pass proves "
    "little beyond no harm.",
)


def season_rows(season, saved, games, low, lists, dob, days, model, k_average) -> tuple[pd.DataFrame, dict]:
    """One season's saved projections as live today (`old`), with his average so far; and after_round -> player_id ->
    points the season model adds to his next game."""
    raw = saved[saved["season"] == season].reset_index(drop=True)
    r = average_rows(season, saved, games, lists, dob).assign(age=raw["age"])
    shift = NEXT_SHARE * (r["old"] - raw["base"]) * quarter_factor(season)
    shifts = {int(a): pd.Series(g.to_numpy(), index=r.loc[g.index, "player_id"])
              for a, g in shift.groupby(r["after_round"])}
    r["old"] = with_average(r, {season: model}, k_average)
    parts = []
    for after, g in r.groupby("after_round"):
        past = games[games["date"] <= days[season, int(after)]]
        form = so_far(past, low.loc[past.index], season)
        parts.append(g.assign(in_games=g["player_id"].map(form["in_games"]).fillna(0),
                              in_average=g["player_id"].map(form["in_average"]).astype(float)))
    return pd.concat(parts, ignore_index=True), shifts


def choice_next(model, f, games, shifts, models, k_average) -> pd.DataFrame:
    """Out-of-fold next-game projections of the choice seasons with everything live adds to them."""
    scored = f[trainable(f) & f["season"].isin(CHOICE)]
    keys = pd.MultiIndex.from_frame(scored[["game_key", "player_id"]])
    cached = joblib.load(OOF_PATH) if OOF_PATH.exists() else None
    if cached is None:
        made = oof_expected_scores(model, f, val_seasons=CHOICE).loc[scored.index]
        cached = {"version": model.version, "expected": pd.Series(made.to_numpy(float), index=keys)}
        joblib.dump(cached, OOF_PATH)
    expected = cached["expected"].reindex(keys)          # by game and player: the rows' order is the database's
    if cached["version"] != model.version or len(cached["expected"]) != len(keys) or expected.isna().any():
        raise ValueError(f"{OOF_PATH.name} is from another model or other games: delete it to make it again")
    expected = pd.Series(expected.to_numpy(), index=scored.index)
    expected = expected * load_ramp().multipliers(ramp_buckets(f).loc[expected.index])
    rows = f.loc[expected.index, ["game_key", "player_id", "season", "date", "is_final"]].reset_index(drop=True)
    e = expected.to_numpy(float)
    e = e * season_multipliers(e, rows, shifts)
    career = games[["game_key", "player_id"]].assign(career_games=career_games(games))
    rows = rows.merge(career, on=["game_key", "player_id"], how="left", validate="one_to_one")
    averages = {s: m.rows["average"] for s, m in models.items()}
    return rows[["game_key", "player_id"]].assign(old=e * new_multipliers(e, rows, averages, k_average))


def stored_next(conn) -> pd.DataFrame:
    """The stored backtest's next-game projections (2022-2026): they must be as live today."""
    with conn.cursor() as cur:
        cur.execute("SELECT DISTINCT model_version FROM fantasy_estimates WHERE source = 'backtest'")
        versions = [v for v, in cur.fetchall()]
        if not versions or any("+season+new" not in v or "+in-season" in v for v in versions):
            raise ValueError(f"The stored next-game projections aren't today's ({versions}): seed_fantasy_backtest.py")
        cur.execute("""SELECT f.match_id, e.player_id, e.expected_score FROM fantasy_estimates e
                       JOIN fixtures f ON f.id = e.fixture_id WHERE e.source = 'backtest' AND f.match_id IS NOT NULL
                       ORDER BY e.fixture_id, e.player_id""")
        return pd.DataFrame(cur.fetchall(), columns=["game_key", "player_id", "old"]).astype({"old": float})


def stored_averages(conn, days) -> dict:
    """season -> [(as-of day, player_id -> projected rest-of-season average)] from the season replay."""
    with conn.cursor() as cur:
        cur.execute("""SELECT season, after_round, player_id, expected_rest_avg FROM fantasy_season_projections
                       WHERE source = 'backtest' AND expected_rest_avg IS NOT NULL ORDER BY 1, 2, 3""")
        rows = pd.DataFrame(cur.fetchall(), columns=["season", "after_round", "player_id", "avg"])
    out: dict = {}
    for (s, after), g in rows.groupby(["season", "after_round"]):
        if (int(s), int(after)) in days:
            out.setdefault(int(s), []).append((days[int(s), int(after)], g.set_index("player_id")["avg"].astype(float)))
    return out


def mae(frame, new) -> float:
    return float(np.abs(np.asarray(new, float) - frame["actual"]).mean())


def moved(frame, s: InSeason) -> np.ndarray:
    return move(frame["old"], frame["in_average"] * frame["factor"], frame["in_games"], s)


def towards(frame, w: float) -> np.ndarray:
    """Candidate B: a share of the season projection, except where his role changed."""
    target = frame["season_avg"].where(~frame["reason"].isin(SKIP))
    return np.where(target.notna(), frame["old"] + w * (target - frame["old"]), frame["old"])


def limited(old, new) -> np.ndarray:
    """A next-game projection moves within NEXT_LIMITS, as in_season.next_game_multipliers."""
    old = np.asarray(old, float)
    return np.clip(new, old * NEXT_LIMITS[0], old * NEXT_LIMITS[1])


def five_ahead(games: pd.DataFrame) -> pd.Series:
    """Per home-and-away game: the mean of his next five scores that season, this one included (at least FEWEST_AHEAD;
    NaN with fewer)."""
    ha = games[~games["is_final"].astype(bool)].sort_values(["date", "game_key"], kind="stable")
    mean = ha.groupby(["player_id", "season"])["fantasy_points"].transform(
        lambda s: s[::-1].rolling(5, min_periods=FEWEST_AHEAD).mean()[::-1])
    return mean.reindex(games.index)


def next_game_rows(old: pd.DataFrame, games: pd.DataFrame, low: pd.Series, features: pd.DataFrame) -> pd.DataFrame:
    """Every home-and-away next-game projection with its score, his average before that game and whether his role
    changed."""
    form = before_each(games, low)
    g = games[["game_key", "player_id", "season", "round_number", "date", "is_final"]].assign(
        actual=games["fantasy_points"], in_games=form["in_games"], in_average=form["in_average"],
        next_five=five_ahead(games), factor=games["season"].map(quarter_factor))
    reason = features[["game_key", "player_id"]].assign(reason=reasons(features))
    g = g.merge(reason, on=["game_key", "player_id"], how="left", validate="one_to_one")
    rows = old.merge(g, on=["game_key", "player_id"], how="left", validate="one_to_one")
    lost = rows[["season", "reason"]].isna().any(axis=1)
    if lost.any():
        raise ValueError(f"{int(lost.sum())} next-game projections have no game")
    rows = rows[~rows["is_final"].astype(bool)].reset_index(drop=True)
    return rows.astype({"season": int, "round_number": int, "is_final": bool})


def inside(rows, new) -> float:
    """The share of scores inside the ranges around `new`."""
    p = load_ranges().percentiles(new)
    return float(((p[:, 0] <= rows["actual"]) & (rows["actual"] <= p[:, 2])).mean())


def season_points(frame, averages, days, settings: InSeason | None) -> dict:
    """season -> [(as-of day, player_id -> projected rest-of-season average in that season's points)], with the
    in-season step when `settings`: the choice seasons from `frame` (season_rows), the test seasons from the stored
    replay (`averages`: with_form())."""
    out: dict = {}
    for (s, after), g in frame[frame["season"].isin(CHOICE)].groupby(["season", "after_round"]):
        new = moved(g, settings) if settings else g["old"].to_numpy(float)
        out.setdefault(int(s), []).append((days[int(s), int(after)],
                                           pd.Series(new * quarter_factor(int(s)), index=g["player_id"].to_numpy())))
    for s, points in averages.items():
        out[s] = [(day, pd.Series(move(a["average"], a["in_average"], a["in_games"], settings) if settings
                                  else a["average"].to_numpy(float), index=a.index) * quarter_factor(s))
                  for day, a in points]
    return {s: sorted(points, key=lambda p: p[0]) for s, points in out.items()}


def with_form(averages: dict, games: pd.DataFrame, low: pd.Series) -> dict:
    """stored_averages() with each player's average so far on the day."""
    out: dict = {}
    for s, points in averages.items():
        for day, average in points:
            past = games[games["date"] <= day]
            form = so_far(past, low.loc[past.index], s).reindex(average.index)
            out.setdefault(s, []).append((day, pd.DataFrame({"average": average, "in_average": form["in_average"],
                                                             "in_games": form["in_games"].fillna(0)})))
    return out


def season_average(rows: pd.DataFrame, points: dict) -> pd.Series:
    """The season projection in force on each game's day (NaN: none)."""
    return season_shift(rows, points).replace(0.0, np.nan)


def choices(scores: dict) -> dict:
    return {f"{s.share}|{s.k}": v for s, v in scores.items()}


def main() -> int:
    if sys.argv[1:] not in ([], ["--check"]):       # a mistyped flag must not start the real test
        print("Usage: fit_fantasy_in_season.py [--check]", file=sys.stderr)
        return 1
    check = "--check" in sys.argv
    if REPORT_PATH.exists() and not check:
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    cal, model, seasons = load(FIT_PATH), load_model(HOLDOUT_MODEL_PATH), (*CHOICE, *TEST)
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), win_probabilities(conn))
        lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
        data = read_new_player_data(conn, games, lists, dob)
        days = {(s, a): d for s in seasons for a, d in as_of_points(club_games(games), s)}
        stored, averages = stored_next(conn), stored_averages(conn, days)
    if set(averages) != set(TEST):
        raise ValueError(f"Season replay rows only for {sorted(averages)}: run replay_fantasy_season.py --rows")
    low, k_average = low_minutes_games(games), cal.new_players.k_average
    averages = with_form(averages, games, low)
    done = Parallel(n_jobs=JOBS)(delayed(project)(data, s, cal.new_players) for s in seasons)
    empty = [s for s, m in zip(seasons, done) if m.rows.empty]
    if empty:
        raise ValueError(f"The new-player model projects no one for {empty}: check its data")
    models = dict(zip(seasons, done))
    saved = joblib.load(ROWS_PATH)
    parts = Parallel(n_jobs=JOBS)(delayed(season_rows)(s, saved, games, low, lists, dob, days, models[s], k_average)
                                  for s in seasons)
    frame = pd.concat([rows for rows, _ in parts], ignore_index=True).assign(factor=1.0)
    shifts = {s: sorted(((days[s, a], points) for a, points in shift.items()), key=lambda p: p[0])
              for s, (_, shift) in zip(seasons, parts) if s in CHOICE}
    features = build_features(games, model.settings)
    early = choice_next(model, features, games, shifts, {s: models[s] for s in CHOICE}, k_average)
    following = next_game_rows(pd.concat([early, stored], ignore_index=True), games, low, features)

    if check:                     # what happened is dealt out at random: the run works the same but shows nothing real
        rng = np.random.default_rng(0)
        for f, column in ((frame, "actual"), (following, "actual"), (following, "next_five")):
            f[column] = rng.permutation(f[column].to_numpy())

    def counted(f) -> dict:
        out = {}
        for name, which in (("choice", CHOICE), ("test", TEST)):
            part = f[f["season"].isin(which)]
            out[name] = {"rows": len(part), "scored": int((part["in_games"] > 0).sum())}
        return out

    def split(f):
        return f[f["season"].isin(CHOICE)].reset_index(drop=True), f[f["season"].isin(TEST)].reset_index(drop=True)

    report = {"run": date.today().isoformat(), "choice_seasons": list(CHOICE), "test_seasons": list(TEST),
              "notes": list(NOTES),
              "season_rows": counted(frame.assign(in_games=frame["in_games"].where(frame["after_round"] >= 0, 0))),
              "next_rows": counted(following)}

    # Part 1: season averages. A player without a game this season can't change, so he isn't scored. A rehearsal goes
    # on as if each part had chosen something and passed, so that every later step runs.
    under_way = frame[frame["after_round"] >= 0]
    under_way = under_way.assign(top=in_top(under_way))           # ranked among everyone on the board
    choice, test = split(under_way[under_way["in_games"] > 0])
    scores = {s: mae(choice, moved(choice, s)) for s in GRID}
    chosen = pick(scores)
    if check and chosen.share == 0:
        chosen = GRID[-1]
    report["season"] = {"choice": choices(scores), "chosen": asdict(chosen), "passed": False}
    in_season = None
    if chosen.share > 0:
        rows = test.assign(new=moved(test, chosen))
        up = rows["in_average"] > rows["old"]
        hot = (rows["age"] >= HOT_AGE) & (rows["in_average"] >= rows["old"] + HOT_START)
        result = season_gate(rows)
        report["season"].update(passed=result["passed"], gate=result, risers=compare(rows[up]),
                                fallers=compare(rows[rows["in_average"] < rows["old"]]), hot_starts=compare(rows[hot]))
        in_season = chosen if result["passed"] or check else None

    # Part 2A: next-game projections towards this season's average.
    choice, test = split(following[following["in_games"] > 0])
    scores = {s: mae(choice, limited(choice["old"], moved(choice, s))) for s in GRID}
    chosen = pick(scores)
    if check and chosen.share == 0:
        chosen = GRID[-1]
    report["next"] = {"choice": choices(scores), "chosen": asdict(chosen), "passed": False,
                      "coverage_before": inside(test, test["old"])}
    in_season_next = None
    if chosen.share > 0:
        rows = test.assign(new=limited(test["old"], moved(test, chosen)))
        result = next_gate(rows, inside(rows, rows["new"]))
        report["next"].update(passed=result["passed"], gate=result)
        in_season_next = chosen if result["passed"] or check else None

    # Part 2B: on top of A, towards his season projection (with Part 1's step if it passed).
    points = season_points(frame, averages, days, in_season)
    after = following.assign(season_avg=season_average(following, points))
    weight = 0.0
    if in_season_next is None:
        report["towards_season"] = {"skipped": "this season's average didn't pass", "passed": False}
    else:
        after["old"] = limited(after["old"], moved(after, in_season_next))
        choice, test = split(after[after["in_games"] > 0])
        scores = {w: mae(choice, limited(choice["old"], towards(choice, w))) for w in WEIGHTS}
        w = min(w for w, e in scores.items() if e <= min(scores.values()) + TIE)
        if check and w == 0:
            w = WEIGHTS[-1]
        report["towards_season"] = {"choice": {str(k): v for k, v in scores.items()}, "chosen": w, "passed": False}
        if w > 0:
            rows = test.assign(new=limited(test["old"], towards(test, w)))
            result = next_gate(rows, inside(rows, rows["new"]))
            report["towards_season"].update(passed=result["passed"], gate=result)
            weight = w if result["passed"] or check else 0.0
    if weight:                                       # never before his first game: nothing may change pre-season
        after["old"] = np.where(after["in_games"] > 0, limited(after["old"], towards(after, weight)), after["old"])

    # Part 3: how far apart the two projections are, before any change and with what passed.
    before = following.assign(season_avg=season_average(following, season_points(frame, averages, days, None)))
    report["gaps"] = {name: gaps(f[f["season"].isin(TEST)].rename(columns={"old": "next"}))
                      for name, f in (("before", before), ("after", after))}

    text = json.dumps(report, indent=2, default=float)      # before the rehearsal stops, so it covers this too
    print(text)
    if check:
        print("Rehearsal finished: nothing written. The numbers above are meaningless.")
        return 0
    REPORT_PATH.write_text(text)
    if in_season or in_season_next:
        cal = load(FIT_PATH)      # again: another script may have saved its own setting to it since
        cal.in_season, cal.in_season_next, cal.next_weight = in_season, in_season_next, weight
        save(cal, FIT_PATH)
    for name, kept in (("Season averages", in_season), ("Next game, this season's average", in_season_next),
                       ("Next game, his season projection", weight or None)):
        print(f"{name}: {f'ADOPTED {kept}' if kept else 'NOT ADOPTED (nothing changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
