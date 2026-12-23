from datetime import date

import pytest

from elo.config import EloConfig
from elo.engine import EloEngine
from elo.models import MatchResult
from ladder.backtest import (MarginLine, backtest_checkpoints, cut_points, final_places, mean_totals,
                             season_checkpoints)

ZERO_MARGIN = MarginLine(0.0, 0.0, 0.0)


def m(season, rnd, home, away, hg, ag, day, final=False):
    return MatchResult(season=season, round_number=rnd, is_final=final, home_team=home, away_team=away,
                       home_goals=hg, home_behinds=5, away_goals=ag, away_behinds=5,
                       match_id=f"{season}-{rnd}-{home}-{away}", date=date(season, 3, day))


def season(year, last_round_home_goals=10):
    return [
        m(year, 0, "A", "B", 15, 8, 1),                          # Opening Round: C and D have a bye
        m(year, 1, "C", "D", 12, 9, 8), m(year, 1, "A", "C", 11, 9, 9),
        m(year, 2, "B", "D", last_round_home_goals, 10, 15), m(year, 2, "D", "A", 8, 14, 16),
        m(year, 3, "A", "D", 11, 10, 23, final=True),
    ]


def test_cut_points_start_pre_season_and_stop_before_the_last_round():
    home_away = [x for x in season(2010) if not x.is_final]

    assert cut_points(home_away) == [(None, 0), (0, 1), (1, 3)]


def test_a_postponed_game_stays_in_the_remaining_games():
    games = [m(2010, 1, "A", "B", 9, 8, 1), m(2010, 2, "C", "D", 9, 8, 2), m(2010, 1, "C", "A", 9, 8, 3),
             m(2010, 3, "A", "D", 9, 8, 9)]

    # round 2 began before round 1's C-A was played: after round 1 only A-B counts as played, C-A is still to come
    assert cut_points(games) == [(None, 0), (1, 1), (2, 3)]


def test_a_game_postponed_to_late_season_does_not_swallow_later_checkpoints():
    games = [m(2010, 0, "A", "B", 9, 8, 1), m(2010, 1, "C", "D", 9, 8, 2), m(2010, 1, "A", "C", 9, 8, 3),
             m(2010, 2, "B", "D", 9, 8, 4), m(2010, 2, "D", "A", 9, 8, 5), m(2010, 3, "A", "D", 9, 8, 6),
             m(2010, 0, "C", "B", 9, 8, 28)]   # round 0 game postponed to the end of the season

    # indices: R0 0, R1 1-2, R2 3-4, R3 5, late R0 6 (len 7). First later-round game: after 0 -> 1, after 1 -> 3,
    # after 2 -> 5, after 3 -> 7 (dropped: nothing left to play)
    assert cut_points(games) == [(None, 0), (0, 1), (1, 3), (2, 5)]


def test_checkpoints_hold_the_played_games_and_predict_the_rest():
    points = season_checkpoints(EloEngine(EloConfig()), season(2010), ZERO_MARGIN)

    assert [c.after_round for c in points] == [None, 0, 1]
    assert [len(c.played) for c in points] == [0, 1, 3]
    assert [len(c.remaining) for c in points] == [5, 4, 2]
    assert points[0].share_remaining == 1.0
    assert points[2].share_remaining == pytest.approx(2 / 5)
    assert points[0].teams == ["A", "B", "C", "D"]
    assert all(c.remaining[0].pred_home_margin == 0.0 for c in points)


def test_a_checkpoint_never_sees_later_results():
    a = season_checkpoints(EloEngine(EloConfig()), season(2010, last_round_home_goals=30), ZERO_MARGIN)
    b = season_checkpoints(EloEngine(EloConfig()), season(2010, last_round_home_goals=2), ZERO_MARGIN)

    assert a[2].remaining == b[2].remaining
    assert a[2].ratings == b[2].ratings


def test_later_checkpoints_use_results_so_far():
    points = season_checkpoints(EloEngine(EloConfig()), season(2010), ZERO_MARGIN)

    assert points[0].ratings["A"] == 1500.0
    assert points[1].ratings["A"] > 1500.0   # A won the Opening Round


def test_backtest_warms_up_on_earlier_seasons_and_returns_only_the_asked_ones():
    margin = MarginLine(2.0, 0.1, 0.0)
    result = backtest_checkpoints(season(2009) + season(2010), EloConfig(), {2010}, margin)

    assert list(result) == [2010]
    assert result[2010][0].ratings["A"] != 1500.0          # carried over from 2009
    first = result[2010][0].remaining[0]
    gap = result[2010][0].ratings[first.home] - result[2010][0].ratings[first.away]
    assert first.pred_home_margin == pytest.approx(2.0 + 0.1 * gap)


def test_final_places_rank_the_home_and_away_ladder():
    places = final_places(season(2010))

    assert places["A"] == 0                         # 3 wins (the final doesn't count)
    assert sorted(places.values()) == [0, 1, 2, 3]


def test_mean_totals_average_home_and_away_totals_per_season():
    totals = mean_totals(season(2010))

    assert totals[2010] == pytest.approx(sum(x.home_score + x.away_score for x in season(2010)[:5]) / 5)


def test_checkpoints_carry_the_date_of_the_last_result_included():
    points = backtest_checkpoints(season(2010) + season(2011), EloConfig(), {2011}, ZERO_MARGIN)[2011]
    assert [(cp.after_round, cp.as_of) for cp in points] == [(None, None), (0, date(2011, 3, 1)), (1, date(2011, 3, 9))]


def test_checkpoints_keep_remaining_games_and_pre_game_inputs():
    matches = season(2010)
    points = season_checkpoints(EloEngine(EloConfig()), matches, ZERO_MARGIN)
    for cp in points:
        assert len(cp.games) == len(cp.pres) == len(cp.remaining)
        for game, pre, rem in zip(cp.games, cp.pres, cp.remaining):
            assert (game.home_team, game.away_team) == (rem.home, rem.away)
            assert rem.home_win_prob == float(pre["expected_home_win_prob"])
    assert points[0].games[0] == matches[0]
    assert all(not g.is_final for cp in points for g in cp.games)
