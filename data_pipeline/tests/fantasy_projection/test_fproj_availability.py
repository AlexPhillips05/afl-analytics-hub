from datetime import date

import numpy as np
import pandas as pd
import pytest

from fantasy_projection.availability import (AvailabilityModel, _estimator, chances_for, club_games, design, fill_places,
                                             fit_availability, gate_terms, player_states, training_frame)
from fantasy_projection.new_players import NewPlayers, Settings, with_shares
from tests.fantasy.helpers import synthetic_games
from tests.fantasy_projection.helpers_injury import injured_out

SEASONS = (2021, 2022, 2023, 2024)


def _world():
    games = synthetic_games(seasons=SEASONS, n_rounds=10)
    # A4 is a fringe player: plays only rounds 1-3 each season.
    games = games[~((games["player_id"] == "A4") & (games["round_number"] > 3))]
    lists = games[["season", "team", "player_id"]].drop_duplicates()
    dob = {p: date(2000, 1, 1) for p in lists["player_id"]}
    return games, lists, dob


def test_states_count_missed_games_and_share():
    games, lists, dob = _world()
    as_of = games.loc[(games["season"] == 2024) & (games["round_number"] == 6), "date"].max()
    st = player_states(games, lists, dob, 2024, as_of, half_life=4.0).set_index("player_id")
    assert st.loc["A4", "missed"] == 3 and st.loc["A1", "missed"] == 0
    assert st.loc["A4", "share"] < 0.5 < st.loc["A1", "share"]
    assert st.loc["A1", "age"] == pytest.approx(24.4, abs=0.2)


def test_training_frame_targets_and_horizons():
    games, lists, dob = _world()
    fr = training_frame(games, lists, dob, [2024], half_life=4.0)
    pre = fr[(fr["as_of_round"] == -1) & (fr["player_id"] == "A4")].sort_values("h")
    assert pre["h"].tolist() == list(range(1, 11)) and pre["played"].tolist() == [1, 1, 1] + [0] * 7
    assert len(club_games(games)) == 2 * len(SEASONS) * 10     # one row per club per game


def test_model_learns_and_the_injury_list_sets_covered_games():
    games, lists, dob = _world()
    model, report = fit_availability(games, lists, dob, fit_seasons=[2022, 2023], val_seasons=[2024])
    assert model.half_life in (4.0, 8.0, 16.0) and "val_log_loss" in report
    as_of = games.loc[(games["season"] == 2024) & (games["round_number"] == 6), "date"].max()
    st = player_states(games, lists, dob, 2024, as_of, model.half_life)
    team_games = pd.DataFrame({"team": ["A", "A"], "game_key": ["n1", "n2"], "h": [1, 2]})
    ch = chances_for(model, st[st["team"] == "A"], team_games, injured_out("A2", season=2024)).set_index(
        ["player_id", "h"])
    assert ch.loc[("A4", 1), "chance"] < ch.loc[("A1", 1), "chance"]
    # Out 1 week: the next game from the table (nil), the one after from its "just after" bucket.
    assert ch.loc[("A2", 1), "chance"] == 0.0 and ch.loc[("A2", 2), "chance"] == 0.6
    assert ch.loc[("A2", 1), "injury_bucket"] == "weeks:out" and ch.loc[("A1", 1), "injury_bucket"] is None


def test_final_point_is_after_the_last_round_once_every_game_is_played():
    from fantasy_projection.availability import as_of_points, final_point
    cg = club_games(synthetic_games())
    season = int(cg["season"].max())
    after_round, as_of = final_point(cg, season)
    s = cg[cg["season"] == season]
    assert after_round == int(s["round_number"].max()) and as_of == s["date"].max()
    # The replay's as-of points stop before the last round; the final point follows it.
    assert max(r for r, _ in as_of_points(cg, season)) < after_round


def test_states_carry_scoring_from_last_season_and_this_one():
    games, lists, dob = _world()
    pre = games.loc[games["season"] == 2024, "date"].min() - pd.Timedelta(days=1)
    st = player_states(games, lists, dob, 2024, pre, half_life=4.0).set_index("player_id")
    last = games[(games["season"] == 2023) & (games["player_id"] == "A1")]
    assert st.loc["A1", "scoring"] == pytest.approx(last["fantasy_points"].mean())
    first = player_states(games, lists, dob, 2021, pd.Timestamp("2021-01-01"), half_life=4.0)
    assert first["scoring"].isna().all()


def test_v3_gives_better_scorers_a_higher_chance_and_keeps_older_terms_as_they_were():
    base = {"missed": 0, "share": 0.5, "career_games": 60, "age": 25.0, "pre": True, "last_games": 11, "h": 1}
    frame = pd.DataFrame([{**base, "scoring": s} for s in (50.0, 105.0, np.nan)])
    np.testing.assert_array_equal(design(frame.drop(columns="scoring"), "v2"), design(frame, "v3")[:, :-4])
    assert np.isfinite(design(frame, "v3")).all()
    rng = np.random.default_rng(0)
    many = pd.concat([frame.iloc[:2]] * 400, ignore_index=True)
    many["played"] = rng.random(len(many)) < np.where(many["scoring"] > 80, 0.92, 0.6)
    model = AvailabilityModel(8.0, _estimator().fit(design(many, "v3"), many["played"]), "v3")
    low, high = model.chances(frame.iloc[:2])
    assert low == pytest.approx(0.6, abs=0.06) and high == pytest.approx(0.92, abs=0.05)


def _gate_rows(n=1200):
    rng = np.random.default_rng(2)
    rows = pd.DataFrame({"player_id": [f"p{i % 300}" for i in range(n)], "season": 2022 + np.arange(n) % 5,
                         "as_of_round": -1, "h": 1, "missed": 0, "last_games": np.where(np.arange(n) % 2, 22, 11),
                         "last_avg": np.where(np.arange(n) % 4 < 2, 100.0, 88.0)})
    truth = np.where(rows["last_avg"] > 95, 0.92, 0.85)
    return rows.assign(played=(rng.random(n) < truth).astype(int)), truth


def test_gate_passes_a_calibrated_model_and_fails_a_worse_one():
    rows, truth = _gate_rows()
    truth = truth * rows["played"].sum() / truth.sum()              # the right total: within 0.7% is a pass mark
    good = gate_terms(rows, np.full(len(rows), 0.7), truth)
    assert good["passed"] and good["pre_season"]["diff"] < 0 and len(good["cells"]) == 4
    bad = gate_terms(rows, truth, np.full(len(rows), 0.7))
    assert not bad["passed"] and not bad["checks"]["pre_season"]


def test_filled_chances_add_up_to_the_places_and_keep_their_order():
    p = np.array([0.95, 0.8, 0.5, 0.2, 0.9, 0.6])
    game = np.array(["a|1"] * 4 + ["b|1"] * 2)
    out = fill_places(p, game, 3)
    assert out[:4].sum() == pytest.approx(3.0) and (np.diff(out[:4]) < 0).all() and (out < 1).all()
    np.testing.assert_array_equal(out[4:], p[4:])                   # two listed players can't fill three places
    lower = fill_places(p[:4], game[:4], np.full(4, 1.5))
    assert lower.sum() == pytest.approx(1.5) and (lower < p[:4]).all()


def test_a_filling_model_fills_each_club_game():
    st = pd.DataFrame({"player_id": list("abcd"), "team": "A", "missed": 0, "share": [1.0, 0.8, 0.5, 0.2],
                       "career_games": 50, "age": 25.0, "pre": False, "last_games": 20, "scoring": 70.0})
    many = pd.concat([st] * 50, ignore_index=True).assign(h=1)
    many["played"] = (np.random.default_rng(0).random(len(many)) < many["share"] * 0.9).astype(int)
    est = _estimator().fit(design(many, "v4"), many["played"])
    ahead = pd.DataFrame({"team": "A", "game_key": ["g1", "g2"], "h": [1, 2]})
    plain = chances_for(AvailabilityModel(8.0, est, "v4"), st, ahead, places=3)
    full = chances_for(AvailabilityModel(8.0, est, "v4", True), st, ahead, places=3)
    np.testing.assert_allclose(full.groupby("game_key")["chance"].sum(), 3.0, atol=1e-5)
    assert plain.groupby("game_key")["chance"].sum().max() < 2.9


def test_club_chances_is_unfilled_then_filled():
    st = pd.DataFrame({"player_id": list("abcd"), "team": "A", "missed": [0, 0, 1, 3], "share": [1.0, 0.8, 0.5, 0.2],
                       "career_games": 50, "age": 25.0, "pre": False, "last_games": 20, "scoring": 70.0,
                       "club_played": 4, "h": 1, "game_key": "g1", "new_share": [np.nan, np.nan, np.nan, 0.9],
                       "new_k": 2.0})
    many = pd.concat([st] * 50, ignore_index=True)
    many["played"] = (np.random.default_rng(0).random(len(many)) < many["share"] * 0.9).astype(int)
    est = _estimator().fit(design(many, "v4"), many["played"])
    plain, full = AvailabilityModel(8.0, est, "v4"), AvailabilityModel(8.0, est, "v4", True)
    p = full.unfilled(st)
    np.testing.assert_array_equal(p[:3], full.chances(st)[:3])
    assert p[3] > full.chances(st)[3]                               # a new player's moves towards his share
    np.testing.assert_array_equal(plain.club_chances(st, 3), p)     # a model that doesn't fill
    np.testing.assert_array_equal(full.club_chances(st, 3), fill_places(p, np.full(4, "A|g1"), 3))
    np.testing.assert_array_equal(full.filled(st, p, 3), full.club_chances(st, 3))
    assert full.filled(st, p, 3).sum() == pytest.approx(3.0) and len(full.filled(st.iloc[:0], p[:0], 3)) == 0


def test_states_count_this_seasons_games_at_any_club_without_finals():
    games, lists, dob = _world()
    day = {r: games.loc[(games["season"] == 2024) & (games["round_number"] == r), "date"].max() for r in (4, 6)}
    final = (games["season"] == 2024) & (games["round_number"] == 5)
    games = games.assign(is_final=games["is_final"].astype(bool) | final)
    moved = lists.assign(team=lists["team"].where(~((lists["season"] == 2024) & (lists["player_id"] == "A4")), "B"))
    st = player_states(games, moved, dob, 2024, day[6], half_life=4.0).set_index("player_id")
    assert st.loc["A1", "season_games"] == 5                                # six rounds, one of them a final
    # A4's three games for A count, but he hasn't played for B, so he isn't "in the side".
    assert st.loc["A4", "season_games"] == 3 and st.loc["A4", "missed"] > 0
    pre = player_states(games, lists, dob, 2024, pd.Timestamp("2024-01-01"), half_life=4.0)
    assert (pre["season_games"] == 0).all()


def _with_a_debutant():
    """_world() with N, on A's list for 2024, whose first game is Round 6."""
    games, lists, dob = _world()
    debut = games[(games["season"] == 2024) & (games["round_number"].between(6, 9)) & (games["player_id"] == "A1")]
    games = pd.concat([games, debut.assign(player_id="N")], ignore_index=True)
    lists = pd.concat([lists, pd.DataFrame([{"season": 2024, "team": "A", "player_id": "N"}])], ignore_index=True)
    return games, lists, {**dob, "N": date(2005, 1, 1)}


def _new(boost, k=2.0):
    return NewPlayers(pd.DataFrame({"average": [50.0], "share": [0.2]}, index=["N"]),
                      Settings(k_share=k, picked_boost=boost))


def test_a_debutants_chances_rise_and_each_club_game_still_adds_up():
    games, lists, dob = _with_a_debutant()
    fit = training_frame(*_world(), [2022, 2023], 4.0)
    est = _estimator().fit(design(fit, "v4"), fit["played"])
    plain, full = (AvailabilityModel(4.0, est, "v4", fill) for fill in (False, True))
    day = games.loc[(games["season"] == 2024) & (games["round_number"] == 6), "date"].max()
    ahead = pd.DataFrame({"team": "A", "game_key": ["n1", "n2", "n3"], "h": [1, 2, 3]})
    st = player_states(games, lists, dob, 2024, day, 4.0)
    assert st.set_index("player_id").loc["N", ["missed", "season_games"]].tolist() == [0, 1]

    def run(model, new):
        return chances_for(model, with_shares(st, new), ahead, places=4).set_index(["player_id", "h"])["chance"]
    none, pulled, boosted = (run(plain, new) for new in (None, _new(None), _new(0.9)))
    added = np.log(boosted / (1 - boosted)) - np.log(none / (1 - none))
    np.testing.assert_allclose(added["N"], [0.9, 0.9 / 4, 0.9 / 9])
    assert (pulled["N"] < none["N"]).all()
    for other in (pulled, boosted):
        pd.testing.assert_series_equal(other.drop("N"), none.drop("N"))
    filled = run(full, _new(0.9))
    np.testing.assert_allclose(filled.groupby("h").sum(), 4.0, atol=1e-5)
    assert filled["N", 1] > run(full, _new(None))["N", 1]
