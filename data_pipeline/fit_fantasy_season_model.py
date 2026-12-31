"""The season model's test (spec 2026-12-31-fantasy-season-model): blended with the walk-forward projections saved by
fit_fantasy_level.py (data/fantasy_level_rows.pkl), scored on 2022-2026 against them alone. The blend was chosen on
2018-2021. The top players' extra share (STAR_WEIGHT) was chosen and checked afterwards; this test is of the flat
WEIGHT. Writes data/fantasy_season_model.json; if every pass mark holds, it is switched on in the replay's
calibration. Run it once (seconds).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_season_model.py
"""
import json
import sys
from contextlib import closing
from datetime import date

import joblib
import numpy as np
import pandas as pd

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.player_matches import read_player_matches
from fantasy.load import games_frame
from fantasy_projection.between import clustered_diff
from fantasy_projection.calibration import FIT_PATH, load, save
from fantasy_projection.season_model import FADE_GAMES, WEIGHT, season_averages

REPORT_PATH = FIT_PATH.parent / "fantasy_season_model.json"
ROWS_PATH = FIT_PATH.parent / "fantasy_level_rows.pkl"
TEST = tuple(range(2022, 2027))
TOP_BOARD, TOP_OVER, OVER_LIMIT = 200, 20, 1.0


def score(rows: pd.DataFrame) -> dict:
    """MAE difference (blend - base) with its SE clustered by player."""
    diff, se = clustered_diff(rows["blend"].to_numpy(), rows["base"].to_numpy(), rows["actual"], rows["player_id"])
    return {"rows": len(rows), "base_mae": float((rows["base"] - rows["actual"]).abs().mean()), "diff": diff, "se": se,
            "base_bias": float((rows["base"] - rows["actual"]).mean()),
            "bias": float((rows["blend"] - rows["actual"]).mean())}


def gate(rows: pd.DataFrame) -> dict:
    """The spec's four pass marks on player x as-of rows (base, blend, actual)."""
    pre, rest = rows[rows["after_round"] < 0], rows[rows["after_round"] >= 0]
    top = pd.concat([g.nlargest(TOP_BOARD, "base") for _, g in pre.groupby("season")])
    over = {c: float(np.mean([(t[c] - t["actual"]).mean() for _, g in pre.groupby("season")
                              for t in [g.nlargest(TOP_OVER, c)]])) for c in ("base", "blend")}
    out = {"pre_season": score(pre), "pre_season_top": score(top), "in_season": score(rest), "top_over": over}
    out["checks"] = {"pre_season": bool(out["pre_season"]["diff"] < -2 * out["pre_season"]["se"]),
                     "pre_season_top": bool(out["pre_season_top"]["diff"] < 0),
                     "in_season": bool(out["in_season"]["diff"] <= out["in_season"]["se"]),
                     "top_over": bool(over["blend"] - over["base"] <= OVER_LIMIT)}
    out["passed"] = all(out["checks"].values())
    return out


def main() -> int:
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), {})
        lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
    rows = joblib.load(ROWS_PATH)
    rows = rows[rows["season"].isin(TEST)].reset_index(drop=True)
    other = pd.concat([g["player_id"].map(season_averages(games, lists, dob, int(s))).astype(float)
                       for s, g in rows.groupby("season")]).reindex(rows.index)
    share = WEIGHT * FADE_GAMES / (FADE_GAMES + (rows["season_games"] - rows["rest_games"]))
    rows["blend"] = (rows["base"] * (1 - share) + other * share).fillna(rows["base"])
    result = gate(rows)
    REPORT_PATH.write_text(json.dumps({"run": date.today().isoformat(), "test": list(TEST), "weight": WEIGHT,
                                       "fade_games": FADE_GAMES, **result}, indent=2, default=float))
    print(json.dumps(result, indent=2, default=float))
    cal = load(FIT_PATH)
    cal.season_model = result["passed"]
    save(cal, FIT_PATH)
    print(f"Season model: {'ADOPTED' if result['passed'] else 'NOT ADOPTED'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
