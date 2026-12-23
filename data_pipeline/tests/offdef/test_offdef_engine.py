import dataclasses
from datetime import date

import pytest

from elo.models import MatchResult
from offdef.config import OffDefConfig
from offdef.engine import OffDefEngine


def _m(season, rnd, home, away, hg, hb, ag, ab, mid=None, d=None, venue=None, final=False):
    return MatchResult(season=season, round_number=rnd, is_final=final, home_team=home, away_team=away,
                       home_goals=hg, home_behinds=hb, away_goals=ag, away_behinds=ab,
                       match_id=mid, date=d, venue=venue)


GAMES = [
    _m(2020, 1, "A", "B", 15, 10, 8, 6, "g1"),
    _m(2020, 2, "B", "C", 12, 12, 11, 5, "g2"),
    _m(2020, 3, "C", "A", 9, 9, 14, 8, "g3"),
    _m(2021, 1, "A", "C", 10, 10, 10, 11, "g4"),
    _m(2021, 2, "B", "A", 16, 7, 7, 9, "g5"),
]


def test_hand_worked_single_game():
    out = OffDefEngine().process_matches([_m(2024, 0, "Home", "Away", 15, 10, 8, 6, "x")])
    row = out.iloc[0]
    assert row["league_avg"] == pytest.approx(90.0)
    assert row["home_pts"] == pytest.approx(3.0)          # label only (venue unknown)
    assert row["exp_home"] == pytest.approx(91.5)
    assert row["exp_away"] == pytest.approx(88.5)
    assert row["od_margin"] == pytest.approx(3.0)
    # fallback conversion 0.5 -> 3.5 points per shot
    assert row["obs_home"] == pytest.approx(0.65 * 25 * 3.5 + 0.35 * 100)   # 91.875
    assert row["obs_away"] == pytest.approx(0.65 * 14 * 3.5 + 0.35 * 54)    # 50.75


def test_hand_worked_update_and_league_average():
    engine = OffDefEngine()
    engine.process_matches([_m(2024, 0, "Home", "Away", 15, 10, 8, 6, "x")])
    k = 0.30  # round 0 -> k_early
    assert engine.att["Home"] == pytest.approx(k * (91.875 - 91.5))
    assert engine.dfn["Away"] == pytest.approx(-k * (91.875 - 91.5))
    assert engine.att["Away"] == pytest.approx(k * (50.75 - 88.5))
    assert engine.dfn["Home"] == pytest.approx(-k * (50.75 - 88.5))
    alpha = 1 - 0.5 ** (2 / 400)   # one game = two team-games
    assert engine.league_avg == pytest.approx(90 + alpha * ((100 + 54) / 2 - 90))


def test_zero_k_keeps_ratings_still_and_margin_is_home_points():
    cfg = OffDefConfig(k_early=0.0, k_late=0.0, finals_k=0.0)
    out = OffDefEngine(cfg).process_matches(GAMES)
    assert (out[["home_att", "home_def", "away_att", "away_def"]] == 0).all().all()
    assert out["od_margin"].tolist() == pytest.approx([3.0] * len(GAMES))


def test_swapping_home_and_away_negates_margin_without_home_points():
    cfg = OffDefConfig(label_pts=0.0, state_pts=0.0)
    swapped = [dataclasses.replace(g, home_team=g.away_team, away_team=g.home_team,
                                   home_goals=g.away_goals, home_behinds=g.away_behinds,
                                   away_goals=g.home_goals, away_behinds=g.home_behinds) for g in GAMES]
    a = OffDefEngine(cfg).process_matches(GAMES)["od_margin"].to_numpy()
    b = OffDefEngine(cfg).process_matches(swapped)["od_margin"].to_numpy()
    assert b == pytest.approx(-a)


def test_no_leakage_from_later_games():
    edited = list(GAMES)
    edited[2] = dataclasses.replace(GAMES[2], home_goals=30, away_goals=1)
    a = OffDefEngine().process_matches(GAMES)
    b = OffDefEngine().process_matches(edited)
    cols = ["home_att", "home_def", "away_att", "away_def", "league_avg", "exp_home", "exp_away", "od_margin"]
    assert a[cols].iloc[:3].to_numpy() == pytest.approx(b[cols].iloc[:3].to_numpy())   # pre-game values up to the edit
    assert a[cols].iloc[3].to_numpy() != pytest.approx(b[cols].iloc[3].to_numpy())     # the edit matters afterwards


def test_carryover_shrinks_ratings_at_a_new_season():
    engine = OffDefEngine(OffDefConfig(carryover=0.5))
    engine.process_matches(GAMES[:3])
    att_a, def_c = engine.att["A"], engine.dfn["C"]
    row = engine.process_matches([GAMES[3]]).iloc[0]   # 2021: A v C
    assert row["home_att"] == pytest.approx(0.5 * att_a)
    assert row["away_def"] == pytest.approx(0.5 * def_c)


def test_conversion_uses_completed_seasons_only():
    engine = OffDefEngine(OffDefConfig(w_shots=1.0))
    out = engine.process_matches(GAMES)
    # 2020 games use the fallback (3.5 pts per shot); 2021 uses 2020's goals / shots
    goals = 15 + 8 + 12 + 11 + 9 + 14
    shots = goals + 10 + 6 + 12 + 5 + 9 + 8
    c = goals / shots
    assert out.iloc[0]["obs_home"] == pytest.approx(25 * 3.5)
    assert out.iloc[3]["obs_home"] == pytest.approx(20 * (6 * c + (1 - c)))


def test_finals_use_finals_k():
    cfg = OffDefConfig(k_early=0.0, k_late=0.0, finals_k=0.2)
    engine = OffDefEngine(cfg)
    engine.process_matches([_m(2024, 25, "A", "B", 15, 10, 8, 6, "f", final=True)])
    assert engine.att["A"] != 0.0


def test_state_bonus_follows_the_vai_rule():
    cfg = OffDefConfig(k_early=0.0, k_late=0.0, finals_k=0.0)
    games = [_m(2024, 1, "West Coast", "Collingwood", 10, 10, 10, 10, "w", venue="Perth Stadium"),
             _m(2024, 2, "Richmond", "Collingwood", 10, 10, 10, 10, "r", venue="M.C.G."),
             _m(2024, 3, "Collingwood", "Carlton", 10, 10, 10, 10, "c", venue="Adelaide Oval")]
    assert OffDefEngine(cfg).process_matches(games)["home_pts"].tolist() == pytest.approx([11.0, 3.0, 3.0])


def test_unknown_team_at_a_known_venue_raises():
    with pytest.raises(ValueError, match="Unknown team"):
        OffDefEngine().process_matches([_m(2024, 1, "Nowhere", "Carlton", 10, 10, 10, 10, venue="M.C.G.")])


def test_out_of_order_input_raises():
    with pytest.raises(ValueError, match="out of order"):
        OffDefEngine().process_matches([GAMES[3], GAMES[0]])
    with pytest.raises(ValueError, match="out of order"):
        OffDefEngine().process_matches([_m(2024, 2, "A", "B", 1, 1, 1, 1, d=date(2024, 4, 2)),
                                        _m(2024, 1, "A", "B", 1, 1, 1, 1, d=date(2024, 4, 1))])


STATS = {"g1": (60.0, 40.0), "g2": (55.0, 50.0), "g3": (45.0, 58.0), "g4": (52.0, 51.0), "g5": (62.0, 41.0)}


def test_w_i50_zero_ignores_stats():
    a = OffDefEngine().process_matches(GAMES)
    b = OffDefEngine().process_matches(GAMES, STATS)
    assert a.drop(columns="used_fallback").equals(b.drop(columns="used_fallback"))


def test_variant_b_without_stats_raises():
    with pytest.raises(ValueError, match="load_team_stats"):
        OffDefEngine(OffDefConfig(w_i50=0.2)).process_matches(GAMES)


def test_variant_b_observed_score_uses_inside_50s():
    cfg = OffDefConfig(w_shots=0.5, w_i50=0.2)
    out = OffDefEngine(cfg).process_matches(GAMES, STATS)
    # first game: fallback 3.5 points per shot, fallback 1.6 points per inside 50
    assert out.iloc[0]["obs_home"] == pytest.approx(0.5 * 25 * 3.5 + 0.2 * 60 * 1.6 + 0.3 * 100)
    # 2021: points per inside 50 from 2020's games
    pts = (100 + 54) + (84 + 71) + (63 + 92)
    i50 = 100 + 105 + 103
    row = out.iloc[3]
    goals, shots = 69, 69 + 50
    c = goals / shots
    assert row["obs_home"] == pytest.approx(0.5 * 20 * (6 * c + (1 - c)) + 0.2 * 52 * pts / i50 + 0.3 * 70)


def test_missing_stats_fall_back_to_variant_a_for_that_game():
    cfg = OffDefConfig(w_shots=0.5, w_i50=0.2)
    stats = dict(STATS, g2=(None, 50.0))
    out = OffDefEngine(cfg).process_matches(GAMES, stats)
    assert out["used_fallback"].tolist() == [False, True, False, False, False]
    assert out.iloc[1]["obs_home"] == pytest.approx(0.5 * 24 * 3.5 + 0.5 * 84)
