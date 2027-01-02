"""The season model and its blend."""
import numpy as np
import pandas as pd
import pytest

from fantasy_projection.aging import AgeCurve
from fantasy_projection.calibration import Calibration, adjustment
from fantasy_projection.in_season import InSeason, InSeasonBlend
from fantasy_projection.new_players import NewPlayerBlend
from fantasy_projection.season_model import (SeasonBlend, blend, next_game_multipliers, next_game_shift,
                                             season_averages)
from fit_fantasy_season_model import gate


def _games(last=2019, n=40, rounds=12):
    rng = np.random.default_rng(0)
    skill = np.linspace(45, 105, n)
    rows = [{"game_key": f"{s}-{r}-{i % 2}", "season": s, "round_number": r, "is_final": False, "played": True,
             "date": pd.Timestamp(s, 4, 1) + pd.Timedelta(days=7 * r), "team": "AB"[i % 2], "player_id": f"p{i}",
             "position": "C", "time_on_ground": 80.0, "fantasy_points": skill[i] + rng.normal(0, 8)}
            for s in range(2013, last + 1) for r in range(1, rounds + 1) for i in range(n)]
    return pd.DataFrame(rows), skill


def _lists(n=40, last=2020):
    return pd.DataFrame([{"season": s, "team": "AB"[i % 2], "player_id": f"p{i}"} for s in range(2013, last + 1)
                         for i in range(n)] + [{"season": last, "team": "A", "player_id": "rookie"}])


def test_projects_each_player_near_his_level_from_earlier_seasons_only():
    games, skill = _games()
    out = season_averages(games, _lists(), {}, 2019)
    # The made-up clubs field 20 players, not 22: the league average is measured over 22.
    assert "rookie" not in out.index and np.corrcoef(out.reindex([f"p{i}" for i in range(40)]), skill)[0, 1] > 0.98
    changed = games.assign(fantasy_points=np.where(games["season"] >= 2019, 500.0, games["fantasy_points"]))
    pd.testing.assert_series_equal(out, season_averages(changed, _lists(), {}, 2019))


def test_a_game_cut_short_by_injury_does_not_pull_him_down():
    games, _ = _games()
    hurt = (games["player_id"] == "p39") & (games["season"] == 2018) & (games["round_number"] == 12)
    short = games.assign(time_on_ground=games["time_on_ground"].mask(hurt, 7.0),
                         fantasy_points=games["fantasy_points"].mask(hurt, 5.0))
    full = games.assign(time_on_ground=games["time_on_ground"], fantasy_points=games["fantasy_points"].mask(hurt, 5.0))
    lists = _lists()
    assert season_averages(short, lists, {}, 2019)["p39"] > season_averages(full, lists, {}, 2019)["p39"] + 2


def test_no_seasons_to_learn_from_gives_nothing():
    games, _ = _games()
    assert season_averages(games, _lists(), {}, 2013).empty


def test_blend_is_forty_percent_before_the_first_game_and_fades():
    players = pd.DataFrame({"age": 25.0, "proj_avg": [60.0, 60.0, 60.0, np.nan], "games_so_far": [0, 2, 0, 0],
                            "season_model": [70.0, 70.0, np.nan, 100.0]})
    blend = SeasonBlend(AgeCurve())
    np.testing.assert_allclose(blend.for_players(players)[:3] * 60, [64.0, 62.0, 60.0])
    assert blend.for_players(players)[3] == 1.0
    np.testing.assert_array_equal(blend.for_players(players.drop(columns="season_model")), np.ones(4))
    curve = AgeCurve(0.01, 0.0)
    older = players.iloc[:1].assign(age=35.0)
    assert SeasonBlend(curve).for_players(older)[0] * 60 == pytest.approx(0.6 * 60 * np.exp(0.1) + 28)


def test_the_season_models_share_rises_for_the_top_players():
    # Plain 40% blends of 104, 90 and 80: shares of 70%, 55% and 40%.
    np.testing.assert_allclose(blend([100.0, 90.0, 80.0], [110.0, 90.0, 80.0], [0, 0, 0]), [107.0, 90.0, 80.0])
    assert blend([88.0], [93.0], [0])[0] == pytest.approx(88 + 5 * (0.4 + 0.3 * 0.5))
    assert blend([100.0], [110.0], [2])[0] == pytest.approx(103.5)


def test_calibration_uses_the_blend_only_when_switched_on():
    cal = Calibration(None, 0.1, AgeCurve(), "t")
    assert isinstance(adjustment(cal), AgeCurve)
    cal.season_model = True
    assert isinstance(adjustment(cal), SeasonBlend)
    del cal.__dict__["season_model"]                       # a file from before the flag
    assert isinstance(adjustment(cal), AgeCurve)


def test_gate_needs_a_real_gain():
    rng = np.random.default_rng(1)
    rows = pd.DataFrame({"player_id": [f"p{i % 300}" for i in range(1200)], "season": 2022 + np.arange(1200) % 2,
                         "after_round": np.where(np.arange(1200) < 600, -1, 5), "actual": rng.normal(70, 15, 1200)})
    rows["base"] = rows["actual"] + rng.normal(0, 10, 1200)
    assert gate(rows.assign(blend=rows["actual"] + 0.8 * (rows["base"] - rows["actual"])))["passed"]
    assert not gate(rows.assign(blend=rows["base"]))["passed"]


class _Flat:
    def for_players(self, players):
        return np.full(len(players), 0.98)


def _next_players():
    return pd.DataFrame({"player_id": ["a", "b", "c"], "proj_avg": [80.0, 80.0, np.nan], "games_so_far": [0, 0, 0],
                         "season_model": [100.0, np.nan, 90.0]})


def test_next_game_shift_is_a_share_of_the_blends_move():
    adjust, players = SeasonBlend(_Flat()), _next_players()
    move = blend([78.4], [100.0], [0])[0] - 78.4
    shift = next_game_shift(players, adjust, 2027, share=0.5)
    assert shift["a"] == pytest.approx(0.5 * move) and shift["b"] == pytest.approx(0.0) and "c" not in shift
    assert next_game_shift(players, adjust, 2020, share=0.5)["a"] == pytest.approx(0.5 * 0.8 * move)
    assert next_game_shift(players, _Flat(), 2027).empty


def test_next_game_multipliers_move_the_score_by_the_shift_within_limits():
    m = next_game_multipliers([80.0, 80.0, 10.0, 0.0], ["a", "x", "a", "a"], pd.Series({"a": 8.0}))
    assert m.tolist() == pytest.approx([1.1, 1.0, 1.25, 1.0])


def test_the_next_game_shift_is_found_through_every_wrapper():
    players = pd.DataFrame({"player_id": ["a"], "age": 25.0, "proj_avg": [60.0], "games_so_far": [0],
                            "season_model": [70.0], "in_average": [90.0], "in_games": [3]})
    inner = SeasonBlend(AgeCurve())
    plain = next_game_shift(players, inner, 2026)
    wrapped = InSeasonBlend(NewPlayerBlend(inner, 2.0), InSeason(0.2, 0.0))
    pd.testing.assert_series_equal(next_game_shift(players, wrapped, 2026), plain)
    assert plain["a"] == pytest.approx(2.0) and next_game_shift(players, AgeCurve(), 2026).empty
