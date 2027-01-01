from datetime import date

from elo.models import MatchResult
from ladder.backtest import MarginLine
from seed_ladder_backtest import backtest_runs

LINE = MarginLine(2.0, 0.12, 0.1)


def m(season, rnd, home, away, hg, ag, day):
    return MatchResult(season=season, round_number=rnd, is_final=False, home_team=home, away_team=away,
                       home_goals=hg, home_behinds=5, away_goals=ag, away_behinds=5,
                       match_id=f"{season}-{rnd}-{home}-{away}", date=date(season, 3, day))


def season(year, d_goals=10):
    return [m(year, 1, "A", "B", 12, 9, 1), m(year, 1, "C", "D", 9, 12, 2),
            m(year, 2, "A", "C", 11, 9, 8), m(year, 2, "B", "D", 10, d_goals, 9),
            m(year, 3, "A", "D", 9, 9, 15), m(year, 3, "B", "C", 8, 13, 16)]


def test_one_run_per_checkpoint_labelled_by_round():
    runs = backtest_runs(season(2021) + season(2022), LINE, seasons=[2022], simulations=200)
    assert [(s, r, a) for s, r, a, *_ in runs] == [(2022, -1, None), (2022, 1, date(2022, 3, 2)),
                                                  (2022, 2, date(2022, 3, 9))]
    assert all(len(p) == 4 for _, _, _, p, _ in runs)


def test_a_later_result_does_not_change_an_earlier_checkpoint():
    a = backtest_runs(season(2021) + season(2022), LINE, seasons=[2022], simulations=200)
    b = backtest_runs(season(2021) + season(2022, d_goals=20), LINE, seasons=[2022], simulations=200)   # round 2 game
    assert a[:2] == b[:2]
    assert a[2] != b[2]


def test_each_checkpoint_goes_through_the_lineup_shift_before_simulating():
    import dataclasses

    from ladder.simulate import Remaining

    seen = []

    def home_always_wins(cp):
        seen.append(cp.after_round)
        return dataclasses.replace(cp, remaining=[Remaining(r.home, r.away, 1.0, 30.0) for r in cp.remaining])

    plain = backtest_runs(season(2021) + season(2022), LINE, seasons=[2022], simulations=200)
    shifted = backtest_runs(season(2021) + season(2022), LINE, seasons=[2022], simulations=200,
                            lineups=home_always_wins)
    assert seen == [None, 1, 2]
    a_first = {p.team: p.first for p in shifted[0][3]}
    assert a_first["A"] == 1.0                       # A is home in every round: wins all three
    assert plain[0][3] != shifted[0][3]
