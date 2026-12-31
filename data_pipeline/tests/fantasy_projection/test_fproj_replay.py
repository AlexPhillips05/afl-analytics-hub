import numpy as np
import pandas as pd
import pytest

from fantasy_projection.availability import as_of_points, club_games
from fantasy_projection.replay import (actuals, bucket, chance_100_check, metrics, preseason_breakdown,
                                       season_schedule)
from tests.fantasy.helpers import synthetic_games


def test_schedule_and_actuals():
    games = synthetic_games(seasons=(2025,), n_rounds=6)
    as_of = games.loc[games["round_number"] == 3, "date"].max()
    sched = season_schedule(games, 2025, as_of, {"2025-m4": 0.7})
    assert sched["round_number"].tolist() == [4, 5, 6] and sched["home_team"].tolist() == ["A"] * 3
    assert sched.loc[sched["game_key"] == "2025-m4", "home_win_prob"].item() == 0.7
    act = actuals(games, 2025, as_of).set_index("player_id")
    assert act.loc["A1", "rest_games"] == 3 and act.loc["A1", "season_games"] == 6


def test_buckets_and_metrics():
    assert [bucket(r) for r in (-1, 0, 6, 7, 15, 16)] == ["pre", "R0-6", "R0-6", "R7-15", "R7-15", "R16+"]
    rows = pd.DataFrame({"after_round": [-1] * 4, "player_id": list("abcd"),
                         "expected_rest_avg": [90.0, 80, 70, 60], "naive_rest_avg": [70.0, 70, 80, 80],
                         "rest_games": [20, 20, 20, 20], "rest_points": [1800.0, 1700, 1300, 1250],
                         "expected_games_remaining": [20.0, 19, 18, 17], "naive_games": [18.0] * 4,
                         "expected_season_avg": [90.0, 80, 70, 60], "season_avg_p10": [80.0, 70, 60, 50],
                         "season_avg_p90": [100.0, 90, 80, 70], "expected_season_total": [1800.0, 1520, 1260, 1020],
                         "season_total_p10": [1500.0, 1300, 1000, 800], "season_total_p90": [2000.0, 1800, 1500, 1300],
                         "season_games": [20] * 4, "season_points": [1800.0, 1700, 1300, 1250]})
    m = metrics(rows)["pre"]
    assert m["rows"] == 4 and m["rest_avg_mae"] < m["naive_rest_avg_mae"]
    assert 0 <= m["avg_coverage"] <= 1 and m["rank_corr"] > 0.9


def _postponed():
    """Round 2's game is postponed to two days after round 3's."""
    games = synthetic_games(seasons=(2025,), n_rounds=6)
    r3 = games.loc[games["round_number"] == 3, "date"].iloc[0]
    games.loc[games["game_key"] == "2025-m2", "date"] = r3 + pd.Timedelta(days=2)
    return games


def test_as_of_points_use_next_round_start_and_remaining_is_by_date():
    games = _postponed()
    day = pd.Timedelta(days=1)
    pts = dict(as_of_points(club_games(games), 2025))
    first = lambda n: games.loc[games["round_number"] == n, "date"].min()
    assert pts[-1] == first(1) - day
    assert pts[1] == first(2) - day and pts[2] == first(3) - day and pts[4] == first(5) - day and 6 not in pts
    # after round 1 (as of the day before the postponed game) round 3 was already played: history, not remaining
    sched = season_schedule(games, 2025, pts[1], {})
    assert set(sched["game_key"]) == {"2025-m2", "2025-m4", "2025-m5", "2025-m6"}
    act = actuals(games, 2025, pts[1]).set_index("player_id")
    assert act.loc["A1", "rest_games"] == len(sched)
    # after round 2 the postponed game is still to come
    sched2 = season_schedule(games, 2025, pts[2], {})
    assert set(sched2["game_key"]) == {"2025-m2", "2025-m3", "2025-m4", "2025-m5", "2025-m6"}
    assert actuals(games, 2025, pts[2]).set_index("player_id").loc["A1", "rest_games"] == len(sched2)


def test_metrics_coverage_and_top50_use_the_right_players():
    n = 60
    played = [0 < i < 55 for i in range(n)]       # p0 (top projected) and p55-p59 never play
    rows = pd.DataFrame({"season": 2025, "after_round": -1, "player_id": [f"p{i}" for i in range(n)],
                         "expected_rest_avg": 80.0, "naive_rest_avg": 80.0,
                         "rest_games": [20 if p else 0 for p in played],
                         "rest_points": [1600.0 if p else 0.0 for p in played],
                         "expected_games_remaining": 20.0, "naive_games": 20.0,
                         "expected_season_avg": [200.0 - i for i in range(n)],
                         "season_avg_p10": 0.0, "season_avg_p90": 1e9, "expected_season_total": 1600.0,
                         "season_total_p10": 100.0, "season_total_p90": 1e9,
                         "season_games": [20 if p else 0 for p in played],
                         "season_points": [1600.0 + (100 - i) if p else 0.0 for i, p in enumerate(played)]})
    m = metrics(rows)["pre"]
    assert m["total_coverage"] == 1.0            # players with no games are not counted as misses
    assert m["top50_overlap"] == 49.0            # predicted p0-p49; actual p1-p50


# --- Elo frozen at the as-of point ---
import dataclasses
from datetime import date

from elo.models import MatchResult
from elo.tuned import STAGE_A_CONFIG
from fantasy_projection.replay import FrozenElo, frozen_win_probs

def _day(i):
    return date(2025, 3, 1) + pd.Timedelta(days=7 * i)


_TEAMS = ["Sydney", "Geelong", "Carlton", "Essendon"]


def _elo_matches(flip: dict | None = None) -> list[MatchResult]:
    flip = flip or {}
    out = []
    for i in range(12):
        home, away = _TEAMS[i % 4], _TEAMS[(i + 1 + (i // 4)) % 4]
        hg, ag = (14, 8) if i % 3 else (8, 14)
        hg, ag = flip.get(i, (hg, ag))
        out.append(MatchResult(season=2025, round_number=i // 2 + 1, is_final=False, home_team=home, away_team=away,
                               home_goals=hg, home_behinds=5, away_goals=ag, away_behinds=7, match_id=f"m{i}",
                               date=_day(i), venue="M.C.G."))
    return out


_GAMES = pd.DataFrame({"game_key": ["m10", "m11"], "home_team": ["Carlton", "Essendon"],
                       "away_team": ["Sydney", "Geelong"], "season": 2025})


def test_frozen_probs_ignore_results_after_as_of_but_not_before():
    as_of = _day(5)  # m0..m5 played
    base = frozen_win_probs(_elo_matches(), STAGE_A_CONFIG, as_of, _GAMES)
    later = frozen_win_probs(_elo_matches({8: (1, 30), 9: (30, 1)}), STAGE_A_CONFIG, as_of, _GAMES)
    earlier = frozen_win_probs(_elo_matches({2: (1, 30)}), STAGE_A_CONFIG, as_of, _GAMES)
    assert base == later
    assert base != earlier
    assert set(base) == {"m10", "m11"} and all(0 < p < 1 for p in base.values())


def test_frozen_elo_incremental_matches_from_scratch_including_backwards():
    matches = _elo_matches()
    fe = FrozenElo(matches, STAGE_A_CONFIG)
    for day in (2, 5, 8, 3, 5, 9):
        as_of = _day(day)
        assert fe.probs(as_of, _GAMES) == frozen_win_probs(matches, STAGE_A_CONFIG, as_of, _GAMES)


def test_preseason_breakdown_by_cell_and_top_n():
    rows = pd.DataFrame({
        "season": [2022] * 4 + [2023] * 4, "after_round": [-1] * 7 + [3],
        "age": [20.0, 20.0, 30.0, 33.0, 20.0, 25.0, 30.0, 30.0], "established": [True, False, True, True] * 2,
        "expected_season_avg": [100.0, 60.0, 90.0, 80.0, 95.0, 85.0, 75.0, 70.0],
        "season_points": [1100.0, 500.0, 800.0, 700.0, 1000.0, 900.0, 700.0, 0.0],
        "season_games": [10, 10, 10, 10, 10, 10, 10, 0]})
    out = preseason_breakdown(rows)
    cell = out["cells"]["<=21/established"]
    assert cell["rows"] == 2 and abs(cell["bias"] - (10.0 + 5.0) / 2) < 1e-12     # (110-100), (100-95)
    assert out["cells"]["<=21/fringe"]["bias"] == -10.0
    assert abs(out["top"]["10"]["bias"] - np.mean([10, -10, -10, -10, 5, 5, -5])) < 1e-12


def test_chance_100_check():
    rng = np.random.default_rng(0)
    p = np.repeat([0.05, 0.5, 0.9], 200)
    rows = pd.DataFrame({"after_round": -1, "season_games": 20, "p_avg_100": p,
                         "season_points": np.where(rng.random(600) < p, 2100.0, 1500.0)})
    good = chance_100_check(rows)
    assert good["passed"] and good["expected"] == pytest.approx(290)
    assert not chance_100_check(rows.assign(p_avg_100=p / 2))["passed"]
