import numpy as np
import pandas as pd

from trends.rows import TREND_FRAME_COLUMNS
from trends.measures import MEASURES, MODEL_MEASURES, WINDOWS
from trends.model import INPUTS, TrendsModel, fit_ridge
from trends.rows import point_rows


def _games(player, team, season, points):
    return pd.DataFrame({"player_id": player, "team": team, "season": season,
                         "round_number": np.arange(1, len(points) + 1),
                         "date": pd.date_range(f"{season}-03-20", periods=len(points), freq="7D"), "line": "mid",
                         **{m: 0.3 for m in MEASURES}}).assign(fantasy_points=np.asarray(points, float),
                                                              time_on_ground=80.0)


def _model(adopted=True):
    rng = np.random.default_rng(0)
    X, y = rng.normal(size=(200, len(INPUTS))), rng.normal(size=200)
    fits = {w: fit_ridge(X, y, 1.0) for w in WINDOWS}
    return TrendsModel(1.0, fits, {w: {m: 1.0 for m in MODEL_MEASURES} for w in WINDOWS}, adopted, "t")


def test_in_season_rows_every_window_with_impact():
    games = _games("a", "Sydney", 2027, [60] * 6 + [90] * 6)
    out = point_rows(_model(), games, pd.DataFrame(columns=["season", "team", "player_id"]), 2027, 12)
    assert list(out.columns) == list(TREND_FRAME_COLUMNS)
    assert sorted(out["window"]) == [3, 5, 8] and out["impact"].notna().all()
    assert out.iloc[0]["measures"]["fantasy_points"][1] == 90.0
    first = out.iloc[0]
    assert first["prior_games"] == 0 and first["last_round"] == 12 and first["games_missed"] == 0


def test_early_rows_carry_prior_games():
    games = pd.concat([_games("a", "Sydney", 2026, [70] * 20), _games("a", "Sydney", 2027, [90] * 3)])
    out = point_rows(_model(), games, pd.DataFrame(columns=["season", "team", "player_id"]), 2027, 3)
    assert dict(zip(out["window"], out["prior_games"])) == {3: 3, 5: 5, 8: 8}


def test_preseason_uses_the_new_club_and_drops_unlisted_players():
    games = pd.concat([_games("a", "Sydney", 2026, [70] * 12), _games("b", "Geelong", 2026, [70] * 12)])
    lists = pd.DataFrame({"season": [2027], "team": ["Carlton"], "player_id": ["a"]})
    out = point_rows(_model(), games, lists, 2027, -1)
    assert set(out["player_id"]) == {"a"} and set(out["team"]) == {"Carlton"} and out["impact"].isna().all()
    assert (out["after_round"] == -1).all() and (out["season"] == 2027).all()
