import numpy as np
import pytest

from ladder.finals import (GRAND_FINAL, PRELIM, SEMI, WEEK_ONE, WILDCARD, FinalsInputs, finals_weeks, host_ground,
                           play_finals)

TEAMS = [f"Club {c}" for c in "ABCDEFGHIJKL"]   # 12 clubs; the ladder order is the club order unless said otherwise
N = len(TEAMS)


def run(spots, gap=None, runs=2000, offsets=None, order=None, **kwargs):
    gap = np.zeros((N, N)) if gap is None else gap
    order = np.tile(np.arange(N), (runs, 1)) if order is None else order
    offsets = np.zeros((runs, N)) if offsets is None else offsets
    got = play_finals(order, offsets, TEAMS, spots, FinalsInputs(gap, kwargs.pop("gf", gap), **kwargs),
                      np.random.default_rng(3))
    return got


def favourites(strength):
    """A gap matrix so big that the stronger club always wins."""
    s = np.array(strength, dtype=float)
    return (s[:, None] - s[None, :]) * 10_000


def reached(chances, stage):
    return [i for i, c in enumerate(chances) if getattr(c, stage) == 1.0]


@pytest.mark.parametrize("spots", [8, 10])
def test_shares_add_up_to_the_clubs_left_each_week(spots):
    got = run(spots)
    for stage, clubs in {"finals": spots, "top4": 4, "last8": 8, "last6": 6, "prelim": 4, "grand_final": 2,
                         "premier": 1}.items():
        assert sum(getattr(c, stage) for c in got) == pytest.approx(clubs)


def test_top_eight_bracket():
    # Strongest to weakest: 8th, 4th, 3rd, 1st, 2nd, then the rest. 8th beats 5th, then 1st (beaten by 4th), then
    # 2nd/3rd's winner (3rd) in the prelim, then 4th in the Grand Final.
    strength = [5, 4, 6, 7, 0, 1, 0.5, 8, 0, 0, 0, 0]
    got = run(8, favourites(strength))
    assert reached(got, "last6") == [0, 1, 2, 3, 5, 7]
    assert reached(got, "prelim") == [1, 2, 3, 7]
    assert reached(got, "grand_final") == [3, 7]
    assert reached(got, "premier") == [7]


@pytest.mark.parametrize("winners, fifths_rival", [((6, 7), 7), ((6, 8), 8), ((9, 7), 9), ((9, 8), 9)])
def test_fifth_meets_the_lower_placed_wildcard_winner(winners, fifths_rival):
    strength = np.full(N, 1.0)
    strength[list(winners)] = 2.0
    strength[4], strength[5] = 0.0, 3.0      # 5th loses to anyone; 6th beats either winner
    got = run(10, favourites(strength))
    assert reached(got, "last8") == sorted([0, 1, 2, 3, 4, 5, *winners])
    assert reached(got, "last6") == sorted([0, 1, 2, 3, 5, fifths_rival])


def test_the_higher_placed_club_hosts():
    gap = np.full((N, N), 10_000.0)          # every host wins
    got = run(10, gap)
    assert reached(got, "prelim") == [0, 1, 2, 3]
    assert reached(got, "premier") == [0]
    reverse = np.tile(np.arange(N)[::-1], (50, 1))
    assert reached(run(10, gap, runs=50, order=reverse), "premier") == [N - 1]


def test_the_grand_final_uses_its_own_gaps():
    got = run(8, np.full((N, N), 10_000.0), gf=np.full((N, N), -10_000.0))
    assert reached(got, "premier") == [1]


def test_offsets_move_a_clubs_chances():
    offsets = np.zeros((2000, N))
    offsets[:, 4] = 10_000
    assert run(8, offsets=offsets)[4].premier == 1.0


def test_results_are_fixed_and_tips_used():
    results = {(WILDCARD, 6, 9): 9, (WILDCARD, 8, 7): 7, (WEEK_ONE, 0, 3): 3, (WEEK_ONE, 1, 2): 1,
               (WEEK_ONE, 4, 9): 4, (WEEK_ONE, 5, 7): 5}
    got = run(10, results=results, tips={(SEMI, 4, 0): 10_000.0})
    assert reached(got, "last6") == [0, 1, 2, 3, 4, 5]
    assert got[4].prelim == 1.0 and got[0].prelim == 0.0     # the tip, stored with the visitor first
    everything = {**results, (SEMI, 0, 4): 0, (SEMI, 2, 5): 2, (PRELIM, 3, 2): 2, (PRELIM, 1, 0): 0,
                  (GRAND_FINAL, 0, 2): 2}
    assert reached(run(10, results=everything), "premier") == [2]


def test_a_result_outside_the_bracket_is_an_error():
    with pytest.raises(ValueError, match="Club A v Club B"):
        run(8, results={(WEEK_ONE, 0, 1): 0})


def test_even_clubs_gain_from_the_double_chance():
    got = run(8, runs=20_000)
    assert got[0].premier == pytest.approx(3 / 16, abs=0.01)   # a 75% chance of the prelim, then two coin flips
    assert got[7].premier == pytest.approx(1 / 16, abs=0.01)


def test_weeks_and_grounds_by_season():
    assert len(finals_weeks(2025)) == 4 and finals_weeks(2026)[0] == WILDCARD
    assert [host_ground(t, 2026) for t in ("Geelong", "Fremantle", "Adelaide", "GWS", "Gold Coast", "Sydney")] == [
        "M.C.G.", "Perth Stadium", "Adelaide Oval", "Sydney Showground", "Carrara", "S.C.G."]
    assert host_ground("West Coast", 2017) == "Subiaco" and host_ground("Port Adelaide", 2013) == "Football Park"
