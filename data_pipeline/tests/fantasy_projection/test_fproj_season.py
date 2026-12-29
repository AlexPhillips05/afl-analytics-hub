from datetime import date

import numpy as np
import pandas as pd
import pytest

from fantasy.artifact import FantasyModel
from fantasy.ramp import RampTable
from fantasy.direct import fit_direct
from fantasy.features import FeatureSettings, build_features
from fantasy.rates import fit_rate
from fantasy.scoring import STATS
from fantasy.simulate import fit_sim_params
from fantasy.tog import fit_tog
from fantasy_projection.aging import IDENTITY, AgeCurve
from fantasy_projection.availability import fit_availability
from fantasy_projection.season import SEASON_ROW_COLUMNS, last_positions, projection_inputs, round_rows, summarise
from tests.fantasy_projection.helpers_injury import injured_out
from tests.fantasy.helpers import synthetic_games


@pytest.fixture(scope="module")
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


def test_inputs_shape_byes_and_new_player(world):
    inputs = world
    assert inputs.remaining_rounds == 3
    a1 = inputs.rounds[inputs.rounds["player_id"] == "A1"].set_index("round_number")
    assert a1.loc[7, "game_key"] is None and a1.loc[7, "chance"] == 0.0 and np.isnan(a1.loc[7, "expected_score"])
    assert a1.loc[6, "opponent"] == "B" and a1.loc[8, "opponent"] == "B"
    players = inputs.players.set_index("player_id")
    assert players.loc["NEW", "games_so_far"] == 0 and players.loc["A1", "games_so_far"] == 5
    assert players.loc["A2", "chance_next"] == 0.0


def test_summary_rows(world):
    rows = summarise(world, sigma=0.1, adjust=IDENTITY, n_sims=500).set_index("player_id")
    assert list(rows.reset_index().columns) == list(SEASON_ROW_COLUMNS)
    a1 = rows.loc["A1"]
    assert 1.9 < a1["expected_games_remaining"] <= 2 and a1["season_total_p10"] <= a1["expected_season_total"]
    assert a1["season_avg_p10"] <= a1["expected_season_avg"] <= a1["season_avg_p90"]
    older = summarise(world, sigma=0.1, adjust=AgeCurve(b1=-0.05), n_sims=500).set_index("player_id")
    assert older.loc["A1", "expected_rest_avg"] < a1["expected_rest_avg"]    # age 25.3 > 25: multiplier < 1
    assert len(round_rows(world, IDENTITY)) == len(world.rounds)


def test_last_position_skips_bench():
    h = pd.DataFrame({"player_id": ["P"] * 3 + ["Q"] * 2, "played": True,
                      "date": pd.to_datetime(["2025-03-01", "2025-03-08", "2025-03-15", "2025-03-01", "2025-03-08"]),
                      "position": ["C", "RK", "INT", "INT", None]})
    assert last_positions(h) == {"P": "RK"}    # Q never named on field: left to the fantasy-position fallback


def test_no_leakage_from_games_after_as_of(world):
    full = world.full
    pd.testing.assert_frame_equal(full.players, world.players)
    pd.testing.assert_frame_equal(full.rounds, world.rounds)
    np.testing.assert_array_equal(full.expected, world.expected)
    np.testing.assert_array_equal(full.chance, world.chance)


def test_matrix_rows_align_with_round_table(world):
    for i, pid in enumerate(world.players["player_id"]):
        rounds = world.rounds[(world.rounds["player_id"] == pid) & world.rounds["game_key"].notna()]
        row = world.expected[i]
        np.testing.assert_allclose(row[~np.isnan(row)], rounds.sort_values("round_number")["expected_score"].to_numpy())


def test_ramp_scales_games_after_a_short_break(world):
    plain = world.full
    args = world.full_args
    ramped = projection_inputs(*args["pos"], **args["kw"], ramp=RampTable({"short": 0.5}))
    ids = plain.players["player_id"].tolist()
    a1, a4, b1 = ids.index("A1"), ids.index("A4"), ids.index("B1")
    # A1 played round 5: s6 untouched; s8 follows A's bye, a short break whether or not he plays s6
    assert ramped.expected[a1, 0] == plain.expected[a1, 0]
    assert abs(ramped.expected[a1, 1] - 0.5 * plain.expected[a1, 1]) < 1e-9
    assert abs(ramped.sd[a1, 1] - 0.5 * plain.sd[a1, 1]) < 1e-9
    # A4 missed rounds 4 and 5: his next game is a short break
    assert abs(ramped.expected[a4, 0] - 0.5 * plain.expected[a4, 0]) < 1e-9
    # B plays every week and B1 played round 5: his first remaining game is untouched
    assert ramped.expected[b1, 0] == plain.expected[b1, 0]
    r = ramped.rounds.set_index(["player_id", "round_number"])["expected_score"]
    q = plain.rounds.set_index(["player_id", "round_number"])["expected_score"]
    assert abs(r[("A1", 8)] - 0.5 * q[("A1", 8)]) < 1e-9


def test_no_or_unadopted_ramp_changes_nothing(world):
    args = world.full_args
    off = projection_inputs(*args["pos"], **args["kw"], ramp=RampTable({"short": 0.5}, adopted=False))
    np.testing.assert_array_equal(np.nan_to_num(off.expected), np.nan_to_num(world.full.expected))


def test_players_carry_development_columns(world):
    p = world.full.players
    assert {"established", "form_gap"} <= set(p.columns)
    assert p["established"].dtype == bool and p["form_gap"].notna().all()


def test_players_carry_between_season_columns(world):
    p = world.full.players.set_index("player_id")
    assert (p.loc["A1", "last_games"], p.loc["NEW", "last_games"]) == (8, 0)
    i = world.full.players["player_id"].tolist().index("A1")
    chance, expected = world.full.chance[i], np.nan_to_num(world.full.expected[i])
    assert p.loc["A1", "proj_avg"] == pytest.approx((chance * expected).sum() / chance.sum())
    assert p["one_season"].dtype == bool


def test_summarise_takes_any_adjustment(world):
    class Half:
        def for_players(self, players):
            return np.full(len(players), 0.5)
    plain = summarise(world.full, 0.0, IDENTITY, n_sims=50)
    half = summarise(world.full, 0.0, Half(), n_sims=50)
    ok = plain["expected_rest_avg"].notna()
    np.testing.assert_allclose(half.loc[ok, "expected_rest_avg"], 0.5 * plain.loc[ok, "expected_rest_avg"])
    r = round_rows(world.full, Half())
    q = round_rows(world.full, IDENTITY)
    np.testing.assert_allclose(r["expected_score"].dropna(), 0.5 * q["expected_score"].dropna())
