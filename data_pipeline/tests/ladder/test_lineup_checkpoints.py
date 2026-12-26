import dataclasses
from collections import Counter
from datetime import date

import pandas as pd
import pytest

from elo.models import MatchResult
from ladder.backtest import Checkpoint, MarginLine
from ladder.lineup_checkpoints import (LineupInputs, asof_inputs, checkpoint_adjustments, club_chances,
                                       remaining_games, with_lineups)
from ladder.simulate import Remaining
from lineups.model import LineupSettings
from lineups.values import ValueSettings

MARGIN = MarginLine(intercept=2.0, elo_coef=0.1, vai_coef=0.05)


def _game(rnd, home, away, mid):
    return MatchResult(season=2026, round_number=rnd, is_final=False, home_team=home, away_team=away,
                       home_goals=0, home_behinds=0, away_goals=0, away_behinds=0, match_id=mid,
                       date=date(2026, 4, rnd), venue="S.C.G.")


def _pre(hr, ar, hv=20.0, av=0.0):
    gap = (hr + hv) - (ar + av)
    return {"home_rating": hr, "away_rating": ar, "home_vai": hv, "away_vai": av,
            "expected_home_win_prob": 1 / (1 + 10 ** (-gap / 400))}


def _cp():
    games = (_game(5, "Sydney", "Geelong", "m1"), _game(6, "Geelong", "Carlton", "m2"),
             _game(6, "Carlton", "Sydney", "m3"), _game(4, "Sydney", "Carlton", "m4"))   # m4: postponed round 4
    pres = tuple(_pre(1550, 1500) for _ in games)
    remaining = [Remaining(g.home_team, g.away_team, float(p["expected_home_win_prob"]), MARGIN(p))
                 for g, p in zip(games, pres)]
    return Checkpoint(season=2026, after_round=4, played=[], remaining=remaining,
                      teams=["Carlton", "Geelong", "Sydney"], ratings={}, as_of=date(2026, 4, 3),
                      games=games, pres=pres)


def _inputs(**over):
    base = dict(values={"a": 10.0, "b": 6.0, "c": 4.0, "d": 8.0}, replacement=2.0,
                baselines={"Sydney": 8.0, "Geelong": 8.0, "Carlton": 8.0},
                sizes={"Sydney": 1.0, "Geelong": 1.0, "Carlton": 1.0}, beta=5.0,
                sheets={"m1": {"Sydney": [("a", None)], "Geelong": [("b", None)]}},
                chances={"Sydney": {"a": 1.0}, "Geelong": {"b": 0.5, "c": 0.5}, "Carlton": {"d": 1.0}})
    base.update(over)
    return LineupInputs(**base)


def test_next_round_uses_the_sheet_later_rounds_are_expected_and_centred():
    adj, counts = checkpoint_adjustments(_cp(), _inputs())
    # m1 (round 5, the next round): sheets. Sydney a=10 -> 5*(10-8)=10; Geelong b=6 -> -10. Not centred.
    assert adj[0] == (pytest.approx(10.0), pytest.approx(-10.0))
    # Expected strengths (size 1): Sydney 10, Geelong 0.5*6+0.5*4=5, Carlton 8 -> raw 10, -15, 0.
    # Round 6 expected sides: m2 Geelong -15, Carlton 0; m3 Carlton 0, Sydney 10 -> mean -1.25.
    assert adj[1] == (pytest.approx(-13.75), pytest.approx(1.25))
    assert adj[2] == (pytest.approx(1.25), pytest.approx(11.25))
    # m4 (postponed round 4) is expected, centred within round 4: Sydney 10, Carlton 0 -> mean 5.
    assert adj[3] == (pytest.approx(5.0), pytest.approx(-5.0))
    assert counts == Counter({"sheet": 2, "expected": 6})


def test_fallbacks_are_none_and_counted():
    inputs = _inputs(sheets={"m1": {"Sydney": [("a", None)]}}, chances=None)
    adj, counts = checkpoint_adjustments(_cp(), inputs)
    assert adj[0] == (pytest.approx(10.0), None)          # Geelong: no sheet rows
    assert adj[1] == (None, None)                          # no fantasy rows at this checkpoint
    assert counts == Counter({"sheet": 1, "none_no_sheet": 1, "none_no_chances": 6})
    adj, counts = checkpoint_adjustments(_cp(), _inputs(baselines={"Sydney": 8.0, "Geelong": 8.0}))
    assert adj[1][1] is None                               # Carlton has no baseline (m2, m3, m4)
    assert counts == Counter({"sheet": 2, "expected": 3, "none_no_baseline": 3})


def test_club_chances_divide_by_games_left_and_clip():
    rows = pd.DataFrame({"team": ["Sydney", "Sydney", "Geelong"], "player_id": ["a", "b", "c"],
                         "expected_games_remaining": [3.0, 1.5, 9.0]})
    assert club_chances(rows, {"Sydney": 3, "Geelong": 2}) == {"Sydney": {"a": 1.0, "b": 0.5},
                                                               "Geelong": {"c": 1.0}}
    assert remaining_games(_cp()) == {"Sydney": 3, "Geelong": 2, "Carlton": 3}


def test_with_lineups_shifts_the_gap_and_keeps_unadjusted_games_exactly():
    cp = _cp()
    out = with_lineups(cp, [(10.0, -10.0), (None, None), (0.0, 0.0), (5.0, None)], MARGIN)
    assert out.remaining[1] is cp.remaining[1] and out.remaining[2] is cp.remaining[2]
    gap = (1550 + 20 + 10) - (1500 - 10)
    assert out.remaining[0].home_win_prob == pytest.approx(1 / (1 + 10 ** (-gap / 400)))
    assert out.remaining[0].pred_home_margin == pytest.approx(2.0 + 0.1 * (1560 - 1490) + 0.05 * 20)
    assert out.remaining[3].pred_home_margin == pytest.approx(2.0 + 0.1 * (1555 - 1500) + 0.05 * 20)
    assert out.games == cp.games and out.played == cp.played


def _pm():
    """Two played matches (Sydney v Geelong on 1 and 2 April) and the next-round match m1 on 5 April."""
    rows = []
    for mid, day, pts in (("p1", 1, 10.0), ("p2", 2, 20.0), ("m1", 5, 99.0)):
        for team, pid in (("Sydney", "a"), ("Geelong", "b")):
            rows.append({"match_id": mid, "season": 2026, "date": date(2026, 4, day), "team": team,
                         "player_id": pid, "position": None, "rating_points": pts})
    return pd.DataFrame(rows)


def test_asof_inputs_see_only_games_up_to_the_checkpoint():
    settings = LineupSettings(ValueSettings(metric="rating_points", half_life=50, shrink=0.0,
                                            replacement_quantile=0.2), baseline_half_life=8)
    cp = dataclasses.replace(_cp(), as_of=date(2026, 4, 2))
    inputs = asof_inputs(_pm(), cp, settings, replacement=2.0, beta=5.0, chances=None)
    # Values average p1 and p2 only (shrink 0): (10 * 0.5**(1/50) + 20) / (0.5**(1/50) + 1) ~= 15; m1's 99 unseen.
    assert inputs.values["a"] == pytest.approx(15.0, abs=0.1)
    assert set(inputs.sheets) == {"m1"}
    assert inputs.sheets["m1"] == {"Sydney": [("a", None)], "Geelong": [("b", None)]}
    assert set(inputs.baselines) == {"Sydney", "Geelong"} and inputs.sizes["Sydney"] == pytest.approx(1.0)
    pre = asof_inputs(_pm(), dataclasses.replace(_cp(), as_of=None), settings, 2.0, 5.0, None)
    assert pre.values == {} and pre.baselines == {}


def test_asof_inputs_ignore_a_remaining_game_played_on_the_checkpoint_day():
    settings = LineupSettings(ValueSettings(metric="rating_points", half_life=50, shrink=0.0,
                                            replacement_quantile=0.2), baseline_half_life=8)
    cp = dataclasses.replace(_cp(), as_of=date(2026, 4, 2))
    pm = _pm()
    pm.loc[pm["match_id"] == "m1", "date"] = date(2026, 4, 2)      # same day as as_of
    inputs = asof_inputs(pm, cp, settings, replacement=2.0, beta=5.0, chances=None)
    assert inputs.values["a"] == pytest.approx(15.0, abs=0.1)
    assert set(inputs.sheets) == {"m1"}


def test_with_lineups_rejects_mismatched_lengths():
    with pytest.raises(ValueError):
        with_lineups(_cp(), [(1.0, 1.0)], MARGIN)


def test_a_next_round_game_played_weeks_later_uses_an_expected_side_not_its_sheet():
    # m5 is a round-5 game (the next round) moved to late May: its team sheet was not known at the checkpoint.
    late = dataclasses.replace(_game(5, "Carlton", "Geelong", "m5"), date=date(2026, 5, 28))
    cp = _cp()
    pre = _pre(1550, 1500)
    cp = dataclasses.replace(cp, games=cp.games + (late,), pres=cp.pres + (pre,),
                             remaining=cp.remaining + [Remaining("Carlton", "Geelong", 0.5, 0.0)])
    sheets = {"m1": {"Sydney": [("a", None)], "Geelong": [("b", None)]},
              "m5": {"Carlton": [("a", None)], "Geelong": [("a", None)]}}
    adj, counts = checkpoint_adjustments(cp, _inputs(sheets=sheets))
    assert counts["sheet"] == 2                    # m1 only
    assert counts["expected"] == 8                 # m5's two sides join the expected ones
    assert adj[0] == (pytest.approx(10.0), pytest.approx(-10.0))   # m1 unchanged


def test_asof_inputs_take_sheets_only_for_next_round_games_within_the_window():
    settings = LineupSettings(ValueSettings(metric="rating_points", half_life=50, shrink=0.0,
                                            replacement_quantile=0.2), baseline_half_life=8)
    late = dataclasses.replace(_game(5, "Sydney", "Geelong", "m5"), date=date(2026, 5, 28))
    cp = dataclasses.replace(_cp(), as_of=date(2026, 4, 2))
    cp = dataclasses.replace(cp, games=cp.games + (late,))
    pm = _pm()
    extra = pm[pm["match_id"] == "m1"].assign(match_id="m5", date=date(2026, 5, 28))
    inputs = asof_inputs(pd.concat([pm, extra], ignore_index=True), cp, settings, 2.0, 5.0, None)
    assert set(inputs.sheets) == {"m1"}
