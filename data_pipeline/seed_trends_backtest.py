"""Backtest player trends 2021-2026 (every round; pre-season from 2022) with the model fitted on the development
seasons (2021-2023, so those seasons' rows are in-sample). Replaces every backtest row.

Usage (from the repo root, data_pipeline venv active; after train_trends.py):
    python data_pipeline/seed_trends_backtest.py
"""
import sys
from contextlib import closing

import pandas as pd

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_team_ids
from db.player_matches import read_player_matches
from db.trends import replace_trends
from trends.measures import as_of_rounds, game_values
from trends.model import HOLDOUT_MODEL_PATH, load_model
from trends.rows import point_rows

SEASONS = (2021, 2022, 2023, 2024, 2025, 2026)
FIRST_PRESEASON = 2022          # 2021's pre-season would read 2020, which has no CBA or kick-in data


def main() -> int:
    model = load_model(HOLDOUT_MODEL_PATH)
    with closing(connect()) as conn:
        games = game_values(read_player_matches(conn))
        lists = read_club_lists(conn)
        parts = []
        for s in SEASONS:
            points = ([-1] if s >= FIRST_PRESEASON else []) + as_of_rounds(games, s)
            parts += [point_rows(model, games, lists, s, r) for r in points]
            print(f"  {s}: {len(points)} as-of points")
        rows = pd.concat(parts, ignore_index=True)
        version = f"trends:{model.fitted_on}:alpha{model.alpha}" + ("" if model.adopted else ":size")
        written = replace_trends(conn, rows, "backtest", read_team_ids(conn), version)
    print(f"Wrote {written} backtest trend rows ({version})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
