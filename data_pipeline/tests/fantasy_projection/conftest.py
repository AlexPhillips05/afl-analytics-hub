"""One small projected world, shared by the season projection tests."""
from datetime import date

import numpy as np
import pandas as pd
import pytest

from fantasy.artifact import FantasyModel
from fantasy.direct import fit_direct
from fantasy.features import FeatureSettings, build_features
from fantasy.rates import fit_rate
from fantasy.scoring import STATS
from fantasy.simulate import fit_sim_params
from fantasy.tog import fit_tog
from fantasy_projection.availability import fit_availability
from fantasy_projection.season import projection_inputs
from tests.fantasy.helpers import synthetic_games
from tests.fantasy_projection.helpers_injury import injured_out


@pytest.fixture(scope="session")
def world():
    games = synthetic_games(seasons=(2022, 2023, 2024, 2025), n_rounds=8)
    # A4 is a fringe player (rounds 1-3 only) so the availability fit sees both outcomes.
    games = games[~((games["player_id"] == "A4") & (games["round_number"] > 3))]
    f = build_features(games)
    train = f[f["exposure"].notna()]
    rates = {s: fit_rate(s, "glm", train) for s in STATS}
    mu = np.column_stack([rates[s].predict_rate(train) for s in STATS]) * train["exposure"].to_numpy()[:, None]
    model = FantasyModel(FeatureSettings(), fit_tog("ridge", train), rates,
                         fit_sim_params(train[list(STATS)].to_numpy(float), mu, train["line"].to_numpy()),
                         "per_stat", fit_direct("ridge", train), 40.0, (2022, 2025), "t")
    lists = games[["season", "team", "player_id"]].drop_duplicates()
    lists = pd.concat([lists, pd.DataFrame({"season": [2025], "team": ["A"], "player_id": ["NEW"]})])
    dob = {p: date(2000, 1, 1) for p in lists["player_id"]}
    availability, _ = fit_availability(games, lists, dob, [2023, 2024], [2025])
    # The 2025 season "after round 5": rounds 6-8 still to play; A has a bye in round 7 (B plays C).
    played = games[(games["season"] < 2025) | (games["round_number"] <= 5)]
    schedule = pd.DataFrame({"game_key": ["s6", "s7", "s8"], "season": 2025, "round_number": [6, 7, 8],
                             "date": pd.to_datetime(["2025-04-12", "2025-04-19", "2025-04-26"]),
                             "home_team": ["A", "B", "B"], "away_team": ["B", "C", "A"],
                             "home_win_prob": [0.6, 0.5, 0.4]})
    as_of = pd.Timestamp("2025-04-06")
    inputs = projection_inputs(model, availability, played, lists, dob, 2025, 5, as_of,
                               schedule, positions={"NEW": ["RUC"]}, injuries=injured_out("A2"))
    full = projection_inputs(model, availability, games, lists, dob, 2025, 5, as_of,
                             schedule, positions={"NEW": ["RUC"]}, injuries=injured_out("A2"))
    inputs.full_args = {"pos": (model, availability, games, lists, dob, 2025, 5, as_of, schedule),
                        "kw": {"positions": {"NEW": ["RUC"]}, "injuries": injured_out("A2")}}
    inputs.full = full
    return inputs
