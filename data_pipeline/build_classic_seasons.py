"""The squad solver's check, inputs: 2022-2026 as they stood before each round, for the website's solver to play (npm
run squad:check). Writes data/classic/season-<year>.json. Needs the yearly price lists saved as
data/classic/prices-<year>.html (https://dreamteamtalk.com/<year>prices/) and the
replay's models, and for 2025 the file its price history was loaded from (data/afl_fantasy_2025_players.json).
About 5 minutes, five seasons at once.

Usage (from the repo root, data_pipeline venv active): python data_pipeline/build_classic_seasons.py
"""
import json
import sys
from contextlib import closing
from pathlib import Path

import pandas as pd
from joblib import Parallel, delayed

from db.classic import read_all_prices
from db.connection import connect
from db.fantasy_lists import positions_before, read_club_lists, read_dates_of_birth
from db.injuries import read_injury_reports, read_named_lists
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.tuned import STAGE_A_CONFIG
from fantasy.artifact import load as load_model
from fantasy.load import games_frame
from fantasy.ramp import load_ramp
from fantasy_classic.past import (AHEAD, bye_rounds, carried_prices, naive_rounds, plain_rounds, priced_games,
                                  real_point_magic, rebuilt_prices, season_rules, solver_players, trades_by_round,
                                  with_prices)
from fantasy_classic.file import price_rows
from fantasy_classic.prices import START_MAGIC
from fantasy_classic.project import KEEP, project_prices, recent_scores
from fantasy_classic.real import scores_by_round
from fantasy_classic.start_prices import match_prices, price_list
from fantasy_projection.availability import club_games
from fantasy_projection.calibration import FIT_PATH, adjustment, load
from fantasy_projection.live import read_new_player_data
from fantasy_projection.replay import FrozenElo
from fantasy_projection.season import round_rows, simulated
from load_classic_prices import history
from replay_fantasy_season import _season_records
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

FOLDER = Path(__file__).parent / "data" / "classic"
SEASONS = (2022, 2023, 2024, 2025, 2026)
HISTORY = {2025: FOLDER.parent / "afl_fantasy_2025_players.json"}      # where its stored price history came from
# AFL Fantasy's id -> ours, where they differ: Nic Martin in the 2025 file (none of his prices were stored).
OTHER_IDS = {"CD_I1026850": "CD_I1012013"}


def build(season: int, start: dict[str, int], real: dict, positions: dict, model, cal, games, lists, dob, elo, reports,
          new) -> dict:
    priced = priced_games(games)
    scores = scores_by_round(priced, season)
    prices, magic = rebuilt_prices(start, scores)
    if real:
        prices, magic = carried_prices(real), real_point_magic(real, scores)
    cg = club_games(games)
    mine = cg[cg["season"] == season]
    byes, last = bye_rounds(mine), int(mine["round_number"].max())
    records = _season_records(model, cal.availability, games, lists, dob, (season,), elo, reports, cal.injury_table,
                              load_ramp(), getattr(cal, "level", False), getattr(cal, "low_minutes", False),
                              getattr(cal, "season_model", False), new)
    ours, naive, plain = [], [], []
    for inputs, _, averages_so_far in records:
        after = inputs.after_round
        if after == 0:                                     # the squad is picked before the Opening Round
            continue
        round_ = max(after, 0) + 1
        now = prices[round_]
        sim = simulated(inputs, cal.sigma, adjustment(cal), KEEP, tau=cal.tau, keep=KEEP)
        recent = recent_scores(priced, season, round_, inputs.players["player_id"].tolist())
        ahead = project_prices(inputs, sim, now, recent, season, round_).prices
        later = ahead[ahead["round"] == min(round_ + AHEAD - 1, last)].set_index("player_id")["price"].to_dict()
        table = round_rows(inputs, adjustment(cal))
        point = {"after": after, "rounds": sorted(int(r) for r in table["round_number"].unique() if r >= 1),
                 "magic": START_MAGIC[season] if after < 0 else magic[after]}
        ours.append({**point, "players": solver_players(table, now, positions[round_], later)})
        for out, rows in ((naive, naive_rounds), (plain, plain_rounds)):
            players = solver_players(rows(table, averages_so_far), now, positions[round_], {})
            out.append({**point, "players": players})
    by_round = {r: {p: s[r] for p, s in scores.items() if r in s} for r in range(1, last + 1)}
    return {"season": season, "rules": season_rules(byes, START_MAGIC[season]), "trades": trades_by_round(byes, last),
            "prices": prices, "scores": by_round, "ours": ours, "naive": naive, "plain": plain}


def main(seasons=SEASONS) -> int:
    absent = [str(path) for s, path in HISTORY.items() if s in seasons and not path.exists()]
    if absent:
        print(f"Missing AFL Fantasy's price history: {', '.join(absent)}", file=sys.stderr)
        return 1
    missing = [s for s in seasons if not (FOLDER / f"prices-{s}.html").exists()]
    if missing:
        print(f"Save https://dreamteamtalk.com/<year>prices/ as data/classic/prices-<year>.html for {missing}.",
              file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), win_probabilities(conn))
        elo = FrozenElo(read_matches(conn), STAGE_A_CONFIG)
        lists, dob, reports = read_club_lists(conn), read_dates_of_birth(conn), read_injury_reports(conn)
        named = read_named_lists(conn)
        cal = load(FIT_PATH)
        settings = getattr(cal, "new_players", None)
        new = (read_new_player_data(conn, games, lists, dob), settings) if settings else None
        positions = {s: {r: {p: pos for p, (pos, _) in positions_before(conn, s, r).items()} for r in range(1, 26)}
                     for s in seasons}
        real = {s: with_prices(read_all_prices(conn, s), price_rows(history(HISTORY[s], s), set(OTHER_IDS))[0],
                               OTHER_IDS) if s in HISTORY else {} for s in seasons}
    model = load_model(HOLDOUT_MODEL_PATH)
    start = {}
    for s in seasons:
        listed = named[named["season"] == s]
        start[s], lost = match_prices(price_list((FOLDER / f"prices-{s}.html").read_text(errors="ignore")), listed)
        print(f"{s}: {len(start[s])} starting prices; not matched: {', '.join(lost) or 'none'}")
    done = Parallel(n_jobs=len(seasons))(
        delayed(build)(s, start[s], real[s], positions[s], model, cal, games, lists, dob, elo, reports, new)
        for s in seasons)
    for d in done:
        path = FOLDER / f"season-{d['season']}.json"
        path.write_text(json.dumps(d))
        print(f"{path.name}: cap ${d['rules']['cap']:,}, byes {d['rules']['byeRounds']}, {len(d['ours'])} points, "
              f"{len(d['ours'][0]['players'])} players")
    return 0


if __name__ == "__main__":
    sys.exit(main())
