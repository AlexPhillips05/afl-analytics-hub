import numpy as np
import pytest

from ladder.simulate import Remaining, sample_margins, shift_probability, simulate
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


def test_shift_probability_leaves_p_alone_with_no_offset_and_moves_it_with_one():
    p = np.array([0.2, 0.5, 0.8])

    assert shift_probability(p, 0.0) == pytest.approx(p)
    assert (shift_probability(p, 50.0) > p).all()
    assert (shift_probability(p, -50.0) < p).all()
    assert shift_probability(0.5, 400.0) == pytest.approx(10 / 11)   # Elo: a 400-point gap is 10 to 1


def test_shift_probability_stays_inside_zero_and_one_at_the_extremes():
    shifted = shift_probability(np.array([0.0, 1.0]), np.array([300.0, -300.0]))

    assert ((shifted > 0) & (shifted < 1)).all()


def test_strength_offsets_widen_the_spread():
    favourite = [Remaining(r.home, r.away, 0.8 if r.home == "A" else 0.2 if r.away == "A" else 0.5, 0.0)
                 for r in ROUND_ROBIN]
    fixed = run(favourite, finals_spots=1)[0]
    noisy = simulate([], favourite, TEAMS, 1, mean_total=170.0, simulations=2000, seed=1, sigma=150.0, slope=0.1)[0]

    assert noisy.finals < fixed.finals                 # the favourite has bad years
    assert noisy.positions[-1] > fixed.positions[-1]   # ...and finishes last more often


def test_offsets_keep_the_ladder_whole():
    projections = simulate([], ROUND_ROBIN, TEAMS, 2, mean_total=170.0, simulations=2000, seed=1, sigma=100.0,
                           slope=0.1)

    assert sum(p.finals for p in projections) == pytest.approx(2.0)
    for p in projections:
        assert sum(p.positions) == pytest.approx(1.0)


def test_offsets_are_deterministic_for_a_seed():
    def go(seed):
        return simulate([], ROUND_ROBIN, TEAMS, 2, mean_total=170.0, simulations=500, seed=seed, sigma=80.0, slope=0.1)

    assert go(3) == go(3)
    assert go(3) != go(4)


def test_simulate_applies_the_slope_to_margins():
    def spread(slope):
        projections = simulate([], ROUND_ROBIN, TEAMS, 2, mean_total=170.0, simulations=2000, seed=1, sigma=150.0,
                               slope=slope)
        percentages = [p.expected_percentage for p in projections]
        return max(percentages) - min(percentages)

    assert spread(1.0) > spread(0.0)


def test_sample_margins_accepts_per_run_means():
    rng = np.random.default_rng(0)
    home_wins = np.ones(4000, dtype=bool)

    low = sample_margins(home_wins, np.full(4000, 0.0), rng)
    high = sample_margins(home_wins, np.full(4000, 30.0), np.random.default_rng(0))

    assert high.mean() > low.mean()
