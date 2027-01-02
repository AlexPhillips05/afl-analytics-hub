from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from fantasy.ramp import RampTable
from fantasy_projection.aging import IDENTITY, AgeCurve
from fantasy_projection.level import target_average
from fantasy_projection.season import (SEASON_ROW_COLUMNS, adjusted_expected, last_positions, league_average,
                                       projection_inputs, round_rows, season_rows, simulated, summarise)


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


def test_level_puts_the_league_average_on_target(world):
    curve = AgeCurve(b1=-0.05)
    assert world.full.level_target is None and adjusted_expected(world.full, curve)[1] == 0.0    # off by default
    inputs = replace(world.full, level_target=league_average(world.full, curve) + 3.0)
    expected, added = adjusted_expected(inputs, curve)
    assert added == pytest.approx(3.0)
    average = (inputs.chance * np.nan_to_num(expected)).sum() / inputs.chance.sum()
    assert average == pytest.approx(inputs.level_target)
    before, after = (summarise(i, 0.0, curve, n_sims=50) for i in (world.full, inputs))
    ok = before["expected_rest_avg"].notna()
    np.testing.assert_allclose(after.loc[ok, "expected_rest_avg"], before.loc[ok, "expected_rest_avg"] + 3.0)
    a, b = (round_rows(i, curve)["expected_score"].dropna() for i in (world.full, inputs))
    np.testing.assert_allclose(b, a + 3.0)


def test_level_flag_sets_the_target_from_games_before_the_as_of_date(world):
    args = world.full_args
    inputs = projection_inputs(*args["pos"], **args["kw"], level=True)
    games, as_of = args["pos"][2], args["pos"][7]
    assert inputs.level_target == pytest.approx(target_average(games[games["date"] <= as_of], 2025))


def test_rows_do_not_depend_on_the_order_players_are_read_in(world):
    """Two databases can sort clubs differently; a player's row must not change with it."""
    inputs = world.full
    order = np.arange(len(inputs.players))[::-1]
    turned = replace(inputs, players=inputs.players.iloc[order].reset_index(drop=True), expected=inputs.expected[order],
                     sd=inputs.sd[order], chance=inputs.chance[order])
    a, b = (summarise(i, 0.12, IDENTITY, n_sims=300, tau=2.0).set_index("player_id") for i in (inputs, turned))
    assert len(a) > 1
    pd.testing.assert_frame_equal(a, b.loc[a.index])


def test_kept_games_come_back_in_input_order_and_give_the_same_rows(world):
    ids = world.players["player_id"].tolist()
    sim = simulated(world, 0.1, IDENTITY, n_sims=200, tau=2.0, keep=20)
    assert sim["plays"].shape == sim["scores"].shape == (20, *world.expected.shape)
    pd.testing.assert_frame_equal(season_rows(world, sim), summarise(world, 0.1, IDENTITY, n_sims=200, tau=2.0))
    assert not sim["plays"][:, ids.index("A2"), 0].any()                          # no chance of his next game
    assert (sim["plays"][:, :, :] <= (world.chance > 0)[None]).all()
    turned = np.arange(len(ids))[::-1]                                            # scores belong to the player, not the row
    other = simulated(replace(world, players=world.players.iloc[turned].reset_index(drop=True),
                              expected=world.expected[turned], sd=world.sd[turned], chance=world.chance[turned]),
                      0.1, IDENTITY, n_sims=200, tau=2.0, keep=20)
    np.testing.assert_array_equal(other["scores"], sim["scores"][:, turned])
    slots = world.rounds[world.rounds["game_key"].notna()].groupby("player_id")["slot"].apply(list)
    assert all(s == list(range(len(s))) for s in slots)                          # each player's nth game
    assert world.rounds.loc[world.rounds["game_key"].isna(), "slot"].isna().all()    # a bye has none
