import numpy as np
import pandas as pd
import pytest

from fantasy.artifact import FantasyModel
from fantasy.direct import fit_direct
from fantasy.features import FeatureSettings, build_features
from fantasy.load import combine, upcoming_frame
from fantasy.rates import fit_rate
from fantasy.scoring import STATS
from fantasy.simulate import draw_scores, fit_sim_params
from fantasy.tog import fit_tog, residual_keys
from fantasy_projection.upcoming import score_sd, upcoming_rows
from tests.fantasy.helpers import synthetic_games

SCHEDULE = pd.DataFrame({"game_key": ["g7", "g8"], "season": 2025, "round_number": [7, 8],
                         "date": pd.to_datetime(["2025-04-19", "2025-04-26"]), "home_team": ["A", "B"],
                         "away_team": ["B", "A"], "home_win_prob": [0.7, np.nan]})


@pytest.fixture(scope="module")
def fitted():
    games = synthetic_games(n_rounds=6)
    f = build_features(games)
    train = f[f["exposure"].notna()]
    rates = {s: fit_rate(s, "glm", train) for s in STATS}
    mu = np.column_stack([rates[s].predict_rate(train) for s in STATS]) * train["exposure"].to_numpy()[:, None]
    sim = fit_sim_params(train[list(STATS)].to_numpy(float), mu, train["line"].to_numpy())
    model = FantasyModel(FeatureSettings(), fit_tog("ridge", train), rates, sim, "per_stat",
                         fit_direct("ridge", train), 40.0, (2024, 2025), "t")
    players = games.drop_duplicates("player_id", keep="last")[["player_id", "team", "position"]]
    up = upcoming_rows(players, SCHEDULE)
    feats = build_features(combine(games, upcoming_frame(up)))
    return model, feats[~feats["played"].astype(bool)]


def test_upcoming_rows_cross_players_and_their_games():
    players = pd.DataFrame({"player_id": ["A1", "B1"], "team": ["A", "B"], "position": ["C", "C"]})
    up = upcoming_rows(players, SCHEDULE)
    assert len(up) == 4 and (up["status"] == "expected").all()
    a = up[up["player_id"] == "A1"].set_index("game_key")
    assert a.loc["g7", "is_home"] and a.loc["g7", "opponent"] == "B" and a.loc["g7", "team_win_prob"] == 0.7
    assert not a.loc["g8", "is_home"] and np.isnan(a.loc["g8", "team_win_prob"])


def test_later_upcoming_rows_differ_only_in_fixture_columns(fitted):
    _, rows = fitted
    fixture_cols = {"game_key", "round_number", "date", "is_home", "team_win_prob", "opponent"} | {
        f"opp_{s}" for s in STATS}
    a = rows[rows["player_id"] == "A1"].sort_values("date")
    same = [c for c in a.columns if c not in fixture_cols and c not in ("played",)]
    pd.testing.assert_series_equal(a.iloc[0][same], a.iloc[1][same], check_names=False)


def test_score_sd_matches_simulation(fitted):
    model, rows = fitted
    exp = model.expected(rows)
    sd = score_sd(model, rows, exp)
    for i in range(3):
        row = rows.iloc[[i]]
        tog, quarter, rates = model._components(row)
        sigma, corr = model.sim.for_line(row["line"].iloc[0])
        pool = model.tog.residual_pool(residual_keys(row).iloc[0])
        draws = draw_scores(tog, quarter, rates, [pool], sigma, corr, 20000, seed=i)
        assert sd[i] == pytest.approx(draws.std(), rel=0.15)
