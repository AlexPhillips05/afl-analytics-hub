from datetime import date

import pytest

from app.roles import RoleGame, build_board, round_label


def g(pid, team, rnd, cba=None, ki=None, po=None, ruck=None, name=None, fp=None, ho=None):
    return RoleGame(pid, name or pid.upper(), team, rnd, date(2026, 3, 1 + rnd), cba, ki, po, ruck, fp, ho)


# Round 1: Sydney v Geelong. Round 2: Sydney v West Coast (Geelong bye). s3 misses round 2.
GAMES = [
    g("s1", "Sydney", 1, cba=20, ki=0, po=0, ruck=0), g("s2", "Sydney", 1, cba=8, ki=5, po=4, ruck=0),
    g("s3", "Sydney", 1, cba=0, ki=0, po=0, ruck=30), g("g1", "Geelong", 1, cba=24, ki=1, po=0, ruck=0),
    g("g2", "Geelong", 1, cba=0, ki=0, po=0, ruck=10),
    g("s1", "Sydney", 2, cba=12, ki=0, po=0, ruck=0), g("s2", "Sydney", 2, cba=12, ki=3, po=3, ruck=40),
    g("w1", "West Coast", 2, cba=None, ki=None, po=None, ruck=0),
]


def test_round_labels():
    assert round_label(0) == "OR" and round_label(7) == "R7"


def test_cba_share_uses_club_total_over_four_and_orders_by_average():
    rounds, players = build_board(GAMES, "cba", None)
    assert [r["label"] for r in rounds] == ["R1", "R2"]
    assert [p["player_id"] for p in players] == ["g1", "s1", "s2"]   # everyone with a CBA; s3/g2/w1 have none
    s1 = next(p for p in players if p["player_id"] == "s1")
    # R1: Sydney total 28 -> 7 bounces, 20/7; R2: total 24 -> 6 bounces, 12/6
    assert s1["cells"][0]["share"] == pytest.approx(20 / 7)
    assert s1["cells"][1]["share"] == pytest.approx(2.0)
    assert s1["avg_share"] == pytest.approx((20 / 7 + 2.0) / 2)
    assert s1["avg_count"] == pytest.approx(16.0) and s1["total"] == 32 and s1["games"] == 2
    assert s1["play_on_pct"] is None and s1["total_play_on"] is None


def test_bye_vs_dnp_and_missing_share():
    _, players = build_board(GAMES, "ruck", None)
    by = {p["player_id"]: p for p in players}
    assert set(by) == {"s3", "g2", "s2"}
    assert by["s3"]["cells"][1] == {"round": 2, "status": "dnp", "count": None, "share": None, "play_on": None,
                                    "hitouts": None}
    assert by["g2"]["cells"][1]["status"] == "bye"
    assert by["s3"]["cells"][0]["share"] == pytest.approx(1.0)       # 30 of Sydney's 30
    # West Coast's R2 CBAs are unrecorded: a w1 CBA share would be None, never 0
    _, cba = build_board([*GAMES, g("w2", "West Coast", 2, cba=None)], "cba", None)
    assert "w1" not in {p["player_id"] for p in cba}


def test_missing_share_is_left_out_of_the_average():
    games = [g("a", "Sydney", 1, cba=0), g("b", "Sydney", 1, cba=0), g("a", "Sydney", 2, cba=8),
             g("b", "Sydney", 2, cba=0)]
    _, players = build_board(games, "cba", None)
    a = players[0]
    assert a["cells"][0]["share"] is None and a["cells"][0]["count"] == 0   # club total 0 -> missing share
    assert a["avg_share"] == pytest.approx(4.0)                             # only round 2 counts (8 / (8/4))


def test_kick_ins_play_on_and_order():
    _, players = build_board(GAMES, "kickins", None)
    assert [p["player_id"] for p in players] == ["s2", "g1"]   # 4.0 per game, then 1.0
    s2 = players[0]
    assert s2["total"] == 8 and s2["total_play_on"] == 7 and s2["play_on_pct"] == pytest.approx(7 / 8)
    assert s2["cells"][0]["count"] == 5 and s2["cells"][0]["play_on"] == 4


def test_kick_in_share_is_of_the_clubs_kick_ins():
    games = [g("a", "Sydney", 1, ki=6, po=5), g("b", "Sydney", 1, ki=2, po=1), g("a", "Sydney", 2, ki=0, po=0),
             g("b", "Sydney", 2, ki=0, po=0)]
    _, players = build_board(games, "kickins", None)
    a = players[0]
    assert a["cells"][0]["share"] == pytest.approx(0.75)    # 6 of Sydney's 8
    assert a["cells"][1]["share"] is None                    # no Sydney kick-ins in round 2: missing, not 0
    assert a["avg_share"] == pytest.approx(0.75) and a["avg_count"] == pytest.approx(3.0)


def test_team_filter_uses_latest_club_and_traded_player_keeps_one_row():
    games = [*GAMES, g("g1", "Sydney", 2, cba=6, ki=0, po=0, ruck=0)]   # g1 moves to Sydney for round 2
    _, players = build_board(games, "cba", "Sydney")
    g1 = next(p for p in players if p["player_id"] == "g1")
    assert g1["team"] == "Sydney" and [c["status"] for c in g1["cells"]] == ["played", "played"]
    # his R1 share uses Geelong's total (24 -> 6 bounces), R2 uses Sydney's (30 -> 7.5)
    assert g1["cells"][0]["share"] == pytest.approx(4.0) and g1["cells"][1]["share"] == pytest.approx(6 / 7.5)
    _, geelong = build_board(games, "cba", "Geelong")
    assert "g1" not in {p["player_id"] for p in geelong}


def test_fantasy_points_count_and_share_of_the_clubs_points():
    games = [g("a", "Sydney", 1, fp=120), g("b", "Sydney", 1, fp=80), g("c", "Sydney", 1, fp=0),
             g("a", "Sydney", 2, fp=60), g("b", "Sydney", 2, fp=140), g("c", "Sydney", 2, fp=None)]
    _, players = build_board(games, "fantasy", None)
    assert [p["player_id"] for p in players] == ["b", "a"]      # by average points (110 v 90); c scored nothing
    a = next(p for p in players if p["player_id"] == "a")
    assert a["cells"][0]["count"] == 120 and a["cells"][0]["share"] == pytest.approx(0.6)   # 120 of 200
    assert a["cells"][1]["share"] == pytest.approx(0.3)                                      # 60 of 200
    assert a["avg_count"] == pytest.approx(90.0) and a["total"] == 180 and a["play_on_pct"] is None


def test_ruck_cells_carry_hitouts_and_the_season_hitout_rate():
    games = [g("r", "Sydney", 1, ruck=30, ho=12), g("f", "Sydney", 1, ruck=10, ho=2), g("r", "Sydney", 2, ruck=20, ho=13)]
    _, players = build_board(games, "ruck", None)
    r = players[0]
    assert r["cells"][0]["hitouts"] == 12 and r["cells"][0]["play_on"] is None
    assert r["total"] == 50 and r["total_hitouts"] == 25 and r["hitout_pct"] == pytest.approx(0.5)
    assert r["play_on_pct"] is None
    _, cba = build_board([*games, g("r", "Sydney", 3, cba=4, ruck=0, ho=0)], "cba", None)
    assert cba[0]["hitout_pct"] is None and cba[0]["cells"][0]["hitouts"] is None   # hitouts only on the ruck grid
