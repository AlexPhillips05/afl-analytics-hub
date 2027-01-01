"""The new-player model's one test (spec 2027-01-01-fantasy-classic-foundation, Part A). Settings are chosen on 2018,
2019 and 2021; then basics, last year's form and practice matches are added in turn, each scored once against what is in
use before it. Averages are scored on the walk-forward projections saved by fit_fantasy_level.py
(data/fantasy_level_rows.pkl) with the season model blended in, as live. Writes data/fantasy_new_players.json; the
groups that pass are switched on in the replay's calibration. Run it once (~2 min).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_new_players.py --check   # rehearsal on shuffled results: writes nothing
    python data_pipeline/fit_fantasy_new_players.py
"""
import json
import sys
from contextlib import closing
from dataclasses import asdict, replace
from datetime import date
from itertools import product

import joblib
import numpy as np
import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.new_players import read_listed_positions, read_other_form, read_player_drafts
from db.player_matches import read_player_matches
from fantasy.load import games_frame
from fantasy_projection.availability import design, training_frame
from fantasy_projection.between import clustered_diff
from fantasy_projection.calibration import FIT_PATH, load, save
from fantasy_projection.new_players import (MAX_GAMES, NewPlayerData, Settings, blend_average, blend_chance,
                                            next_game_multipliers, project)
from fantasy_projection.new_players_gate import gate
from fantasy_projection.season_model import blend, season_averages
from fit_fantasy_availability import fitted, shifted

REPORT_PATH = FIT_PATH.parent / "fantasy_new_players.json"
ROWS_PATH = FIT_PATH.parent / "fantasy_level_rows.pkl"
CHOICE = (2018, 2019, 2021)
TEST = {"basics": tuple(range(2022, 2027)), "form": tuple(range(2023, 2027)), "practice": tuple(range(2022, 2027))}
RIDGES, K_AVERAGES, K_SHARES = (3.0, 10.0, 30.0), (2.0, 5.0, 10.0), (2.0, 4.0, 8.0)
JOBS = 4


def prior_games(games: pd.DataFrame, season: int) -> pd.Series:
    return games[games["season"] < season].groupby("player_id").size()


def average_rows(season, rows, games, lists, dob) -> pd.DataFrame:
    """The saved projections of one season with the season model blended in: `old`, and what the new blend needs."""
    r = rows[rows["season"] == season].reset_index(drop=True)
    so_far = (r["season_games"] - r["rest_games"]).to_numpy(float)
    other = r["player_id"].map(season_averages(games, lists, dob, season)).astype(float)
    prior = r["player_id"].map(prior_games(games, season)).fillna(0).to_numpy(float)
    return r[["player_id", "season", "after_round", "actual"]].assign(
        old=blend(r["base"], other, so_far), prior=prior, career=prior + so_far)


def chance_rows(season, model, frames, games) -> pd.DataFrame:
    """One season's player x as-of x game rows with `old`, the chance of playing before the clubs are filled up. For a
    season the model in use was fitted on, one fitted on the seasons before it."""
    r = frames[season].reset_index(drop=True)
    if season in CHOICE:
        early = pd.concat([f for s, f in frames.items() if s < season], ignore_index=True)
        p = fitted(early, model.terms).predict_proba(design(r, model.terms))[:, 1]
    else:
        p = model.chances(r)
    return r.assign(raw=p, prior=r["player_id"].map(prior_games(games, season)).fillna(0).to_numpy(float))


def with_average(rows, models: dict, k: float) -> np.ndarray:
    """blend_average for every row, from each season's model."""
    new = np.full(len(rows), np.nan)
    for s, m in models.items():
        at = (rows["season"] == s).to_numpy()
        new[at] = rows.loc[at, "player_id"].map(m.rows["average"]).astype(float)
    return blend_average(rows["old"], new, rows["career"], k)


def expected_games(rows, models: dict | None, k: float) -> pd.Series:
    """Games left per player x as-of point, with the clubs' places filled."""
    p = rows["raw"].to_numpy(float)
    if models:
        share = np.full(len(rows), np.nan)
        for s, m in models.items():
            at = (rows["season"] == s).to_numpy()
            share[at] = rows.loc[at, "player_id"].map(m.rows["share"]).astype(float)
        p = blend_chance(p, share, rows["club_played"], k)
    filled = pd.Series(shifted(p, rows, "club"), index=rows.index)
    return filled.groupby([rows["season"], rows["as_of_round"], rows["player_id"]]).sum()


def game_rows(rows, old: tuple, new: tuple) -> pd.DataFrame:
    keys = [rows["season"], rows["as_of_round"], rows["player_id"]]
    out = pd.DataFrame({"old": expected_games(rows, *old), "new": expected_games(rows, *new),
                        "actual": rows["played"].groupby(keys).sum().astype(float),
                        "prior": rows["prior"].groupby(keys).first()})
    return out.reset_index().rename(columns={"as_of_round": "after_round"})


def next_game_rows(conn, games) -> pd.DataFrame:
    """The stored backtest next-game projections (2022-2026) with the score and his AFL games before it. They must be
    from before this model was added to them (seed_fantasy_backtest.py, since 2027-01-01), or it would count twice."""
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM fantasy_estimates WHERE source = 'backtest' AND model_version LIKE '%+new%' LIMIT 1")
        if cur.fetchone():
            raise ValueError("The stored next-game projections already include the new-player model: re-seed them "
                             "without it before testing it again.")
        cur.execute("""SELECT f.match_id, f.season, e.player_id, e.expected_score FROM fantasy_estimates e
                       JOIN fixtures f ON f.id = e.fixture_id WHERE e.source = 'backtest' AND f.match_id IS NOT NULL
                       ORDER BY e.fixture_id, e.player_id""")
        est = pd.DataFrame(cur.fetchall(), columns=["game_key", "season", "player_id", "old"])
    g = games.sort_values(["date", "game_key"], kind="stable")
    g = g.assign(career=g.groupby("player_id").cumcount())
    out = est.merge(g[["game_key", "player_id", "career", "fantasy_points"]], on=["game_key", "player_id"])
    return out.rename(columns={"fantasy_points": "actual"}).assign(old=out["old"].astype(float))


def main() -> int:
    if sys.argv[1:] not in ([], ["--check"]):       # a mistyped flag must not start the real test
        print("Usage: fit_fantasy_new_players.py [--check]", file=sys.stderr)
        return 1
    check = "--check" in sys.argv
    if REPORT_PATH.exists() and not check:
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    cal = load(FIT_PATH)
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), {})
        lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
        form, practice = read_other_form(conn)
        data = NewPlayerData(games, lists, dob, read_player_drafts(conn), read_listed_positions(conn), form, practice)
        following = next_game_rows(conn, games)
    if data.drafts.empty or form.empty or practice.empty:
        print("Load the drafts and other competitions first (fetch_drafts.R, load_drafts.py, "
              "fetch_other_competitions.R --all).", file=sys.stderr)
        return 1
    seasons = (*CHOICE, *TEST["basics"])
    history = tuple(range(2013, 2022))
    half_life = cal.availability.half_life
    frames = dict(zip((*history, *TEST["basics"]), Parallel(n_jobs=JOBS)(
        delayed(training_frame)(games[games["season"] <= s], lists, dob, (s,), half_life)
        for s in (*history, *TEST["basics"]))))
    saved = joblib.load(ROWS_PATH)
    averages = pd.concat([average_rows(s, saved, games, lists, dob) for s in seasons], ignore_index=True)
    chances = pd.concat([chance_rows(s, cal.availability, frames, games) for s in seasons], ignore_index=True)

    if check:                     # what happened is dealt out at random: the run works the same but shows nothing real
        for frame, column in ((averages, "actual"), (chances, "played"), (following, "actual")):
            frame[column] = np.random.default_rng(0).permutation(frame[column].to_numpy())

    def models(settings, which):
        done = Parallel(n_jobs=JOBS)(delayed(project)(data, s, settings) for s in which)
        empty = [s for s, m in zip(which, done) if m.rows.empty]
        if empty:                                   # as the replay: a season silently unchanged would spend the test
            raise ValueError(f"The new-player model projects no one for {empty}: check its data")
        return dict(zip(which, done))

    # Settings: the ridge and the average's fade by the averages' error, then the share's fade by the games' error.
    early_a = averages[averages["season"].isin(CHOICE) & (averages["prior"] <= MAX_GAMES)].reset_index(drop=True)
    early_c = chances[chances["season"].isin(CHOICE)].reset_index(drop=True)
    by_ridge = {ridge: models(Settings(ridge=ridge), CHOICE) for ridge in RIDGES}
    choice = {(ridge, k): float(np.abs(with_average(early_a, by_ridge[ridge], k) - early_a["actual"]).mean())
              for ridge, k in product(RIDGES, K_AVERAGES)}
    ridge, k_average = min(choice, key=choice.get)
    share_choice = {}
    for k in K_SHARES:
        g = game_rows(early_c, (None, 0.0), (by_ridge[ridge], k))
        g = g[g["prior"] <= MAX_GAMES]
        share_choice[k] = float((g["new"] - g["actual"]).abs().mean())
    settings = Settings((), ridge, k_average, min(share_choice, key=share_choice.get))
    print(f"Chosen on {CHOICE}: ridge {ridge}, k_average {k_average}, k_share {settings.k_share}")

    report = {"run": date.today().isoformat(), "choice_seasons": list(CHOICE), "settings": asdict(settings),
              "average_choice": {f"{r}|{k}": v for (r, k), v in choice.items()}, "share_choice": share_choice,
              "groups": {}}
    kept: Settings | None = None
    for group, test in TEST.items():
        trial = replace(settings, groups=(*(kept.groups if kept else ()), group))
        before, after = models(kept, test) if kept else None, models(trial, test)
        a = averages[averages["season"].isin(test)].reset_index(drop=True)
        c = chances[chances["season"].isin(test)].reset_index(drop=True)
        scored = a.assign(old=with_average(a, before, k_average) if before else a["old"],
                          new=with_average(a, after, k_average))
        result = gate(scored, game_rows(c, (before, settings.k_share), (after, settings.k_share)))
        report["groups"][group] = {"test": list(test), **result}
        print(f"{group}: {'KEPT' if result['passed'] else 'not kept'}\n{json.dumps(result, indent=2, default=float)}")
        if result["passed"] or check:
            kept = trial
        if not kept and not check:
            break

    next_game = False
    if kept:
        rows = following[(following["career"] <= MAX_GAMES)].reset_index(drop=True)
        new = rows["old"].to_numpy(float).copy()
        for s, m in models(kept, TEST["basics"]).items():
            at = (rows["season"] == s).to_numpy()
            players = pd.DataFrame({"player_id": rows.loc[at, "player_id"], "career_games": rows.loc[at, "career"],
                                    "new_average": rows.loc[at, "player_id"].map(m.rows["average"]).astype(float)})
            new[at] *= next_game_multipliers(new[at], players, k_average, int(s))
        diff, se = clustered_diff(new, rows["old"], rows["actual"], rows["player_id"])
        next_game = bool(diff < -2 * se)
        report["next_game"] = {"rows": len(rows), "old_mae": float((rows["old"] - rows["actual"]).abs().mean()),
                               "diff": diff, "se": se, "passed": next_game}
        print(f"Next game: {'KEPT' if next_game else 'not kept'} (MAE {diff:+.3f}, SE {se:.3f})")
    report["kept"] = asdict(kept) if kept else None
    text = json.dumps(report, indent=2, default=float)      # before the rehearsal stops, so it covers this too
    if check:
        print("Rehearsal finished: nothing written. The numbers above are meaningless.")
        return 0
    REPORT_PATH.write_text(text)
    if kept:
        cal.new_players, cal.new_players_next = kept, next_game
        save(cal, FIT_PATH)
    print(f"New-player model: {'ADOPTED ' + ', '.join(kept.groups) if kept else 'NOT ADOPTED (nothing changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
