import numpy as np
import pytest

from ladder.simulate import Remaining, sample_margins, simulate
from ladder.standings import Game

TEAMS = ["A", "B", "C", "D"]
ROUND_ROBIN = [Remaining(h, a, 0.5, 0.0) for h in TEAMS for a in TEAMS if h != a]   # 12 coin flips


def run(remaining, played=(), finals_spots=2, simulations=2000, seed=1):
    return simulate(list(played), remaining, TEAMS, finals_spots, mean_total=170.0, simulations=simulations, seed=seed)


def test_same_seed_same_answer():
    assert run(ROUND_ROBIN) == run(ROUND_ROBIN)
    assert run(ROUND_ROBIN) != run(ROUND_ROBIN, seed=2)


def test_each_clubs_positions_sum_to_one_and_each_position_is_filled_once():
    projections = run(ROUND_ROBIN)

    for p in projections:
        assert sum(p.positions) == pytest.approx(1.0)
        assert len(p.positions) == 4
    for place in range(4):
        assert sum(p.positions[place] for p in projections) == pytest.approx(1.0)


def test_finals_chances_add_up_to_the_number_of_spots():
    projections = run(ROUND_ROBIN, finals_spots=2)

    assert sum(p.finals for p in projections) == pytest.approx(2.0)
    assert sum(p.top4 for p in projections) == pytest.approx(4.0)
    assert sum(p.first for p in projections) == pytest.approx(1.0)


def test_a_club_that_wins_every_game_always_finishes_first():
    certain = [Remaining(r.home, r.away, 1.0 if r.home == "A" else 0.0 if r.away == "A" else 0.5, 0.0)
               for r in ROUND_ROBIN]
    a = run(certain)[0]

    assert (a.first, a.expected_wins, a.expected_points) == (1.0, 6.0, 24.0)


def test_a_finished_season_is_certain_and_keeps_the_actual_order():
    played = [Game("C", "A", 90, 60), Game("C", "B", 80, 70), Game("A", "B", 70, 60), Game("D", "B", 50, 40)]
    projections = {p.team: p for p in run([], played=played, simulations=10)}

    assert projections["C"].positions == (1.0, 0.0, 0.0, 0.0)
    assert projections["B"].positions == (0.0, 0.0, 0.0, 1.0)
    assert projections["C"].expected_wins == 2.0
    assert projections["A"].expected_percentage == pytest.approx(130 / 150 * 100)


def test_played_results_are_kept_and_remaining_games_added():
    played = [Game("A", "B", 100, 50)]
    projections = {p.team: p for p in run([Remaining("A", "B", 0.5, 0.0)], played=played)}

    assert 1.0 <= projections["A"].expected_wins <= 2.0
    assert projections["A"].expected_wins + projections["B"].expected_wins == pytest.approx(2.0)


def test_margins_follow_the_winner_and_are_at_least_a_point():
    rng = np.random.default_rng(0)
    home_wins = rng.random(5000) < 0.5

    margins = sample_margins(home_wins, mean_margin=20.0, rng=rng)

    assert (margins[home_wins] >= 1).all()
    assert (margins[~home_wins] <= -1).all()
    assert margins[home_wins].mean() > -margins[~home_wins].mean()   # favoured side wins by more


def test_a_favourite_wins_more_often():
    projections = {p.team: p for p in run([Remaining("A", "B", 0.8, 15.0)])}

    assert projections["A"].expected_wins == pytest.approx(0.8, abs=0.03)
