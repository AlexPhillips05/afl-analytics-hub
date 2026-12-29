import numpy as np
import pandas as pd
import pytest

from fantasy.absences import PARTS, absence_columns, named_weights, part_columns
from fantasy.features import TOG_COLUMNS, build_features, direct_columns, rate_columns, tog_columns
from fantasy.load import combine, upcoming_frame
from fantasy.roster import FINAL_TEAM, build_roster
from tests.fantasy.helpers import synthetic_games


def _team(shares, positions=None, weights=None, played=False, cl=0.0):
    n = len(shares)
    g = pd.DataFrame({"game_key": "g", "team": "A", "position": positions or ["RK"] * n, "played": played,
                      "hitout_share": shares, "cl_share": cl, "short_hitouts": 0.0, "long_hitouts": 1.0})
    return g if weights is None else g.assign(named_weight=weights)


def test_main_ruck_out_and_back_in():
    out = absence_columns(_team([0.3, 0.0], weights=[1.0, 1.0]))
    assert out["ho_supply"].tolist() == pytest.approx([0.3, 0.3])
    assert out["ho_adj"].tolist() == pytest.approx([1.0, 0.0]) and out["ho_gain"][0] == pytest.approx(0.7)
    move = np.log(1.02 / 0.32)
    assert out["ho_form_short"][0] == pytest.approx(move) and out["ho_form_long"][0] == pytest.approx(1 + move)
    back = absence_columns(_team([0.8, 0.8], weights=[1.0, 1.0]))
    assert back["ho_adj"].tolist() == pytest.approx([0.5, 0.5]) and (back["ho_gain"] < 0).all()


def test_limits():
    few = absence_columns(_team([0.1, 0.0], weights=[1.0, 1.0]))
    assert few["ho_adj"][0] == pytest.approx(0.1 / 0.25)                     # the floor on supply
    extra = absence_columns(_team([0.9, 0.0], weights=[0.5, 1.0]))
    assert extra["ho_adj"][0] == 1.0                                        # never more than all of it
    flood = absence_columns(_team([0.5, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9], weights=[1.0] * 9))
    assert flood["ho_form_short"].min() == -1.5
    assert absence_columns(_team([0.0, 0.0], weights=[1.0, 1.0]))["ho_adj"].tolist() == [0.0, 0.0]


def test_weights_of_played_named_and_neutral_rows():
    emergency = absence_columns(_team([0.6, 0.4, 0.5], positions=["RK", "INT", "EMERG"], played=True))
    assert emergency["ho_supply"][0] == pytest.approx(1.0)                  # the emergency's share isn't counted
    neutral = absence_columns(_team([0.3, 0.9]))                            # an upcoming row without a weight
    assert neutral["ho_supply"].tolist() == [1.0, 1.0] and neutral["ho_adj"].tolist() == [0.3, 0.9]
    assert (neutral["ho_gain"] == 0).all() and (neutral["ho_form_short"] == 0).all()
    played = absence_columns(_team([0.3, 0.3], weights=[np.nan, np.nan], played=True))
    assert played["ho_supply"][0] == pytest.approx(0.6)                     # history has no weight: everyone counts


def test_named_weights():
    positions = pd.Series(["RK", "C", *["INT"] * 8, "EMERG"])
    squad = named_weights(positions, final=False)
    assert squad.tolist() == [1.0, 1.0, *[5 / 8] * 8, 0.0]
    assert named_weights(positions, final=True).tolist() == [1.0] * 10 + [0.0]
    assert named_weights(positions[:5], final=False).tolist() == [1.0] * 5   # 3 on the bench: all in


def test_features_use_only_earlier_games_and_who_is_named():
    games = synthetic_games()
    f = build_features(games).set_index(["game_key", "player_id"])
    assert f.loc[("2024-m1", "A0"), "cl_share"] == 0.0                      # no earlier game
    assert f.loc[("2025-m6", "A1"), "cl_share"] == pytest.approx(6 / 8)
    last = (games["game_key"] == "2025-m6") & (games["team"] == "A")
    ruck_out = build_features(games[~(last & (games["player_id"] == "A0"))]).set_index(["game_key", "player_id"])
    assert ruck_out.loc[("2025-m6", "A1"), "cl_adj"] == pytest.approx(1.0)
    assert ruck_out.loc[("2025-m6", "B1"), "cl_adj"] == f.loc[("2025-m6", "B1"), "cl_adj"]


def test_upcoming_rows_are_neutral_without_weights():
    games = synthetic_games()
    nxt = games[games["game_key"] == "2025-m6"].assign(game_key="next", date=pd.Timestamp(2025, 6, 1))
    roster = nxt[["game_key", "season", "round_number", "is_final", "date", "team", "opponent", "is_home", "player_id",
                  "position", "team_win_prob"]]
    roster = roster[roster["player_id"] != "A0"]
    plain = build_features(combine(games, upcoming_frame(roster))).query("game_key == 'next'").set_index("player_id")
    assert plain.loc["A1", "cl_adj"] == plain.loc["A1", "cl_share"] and plain.loc["A1", "cl_supply"] == 1.0
    named = build_features(combine(games, upcoming_frame(roster.assign(named_weight=1.0))))
    assert named.query("game_key == 'next'").set_index("player_id").loc["A1", "cl_adj"] == pytest.approx(1.0)


def test_column_lists_without_parts_are_unchanged():
    assert rate_columns("kicks", ()) == rate_columns("kicks") and tog_columns() == TOG_COLUMNS
    every = tuple(PARTS)
    assert len(direct_columns(every)) == len(direct_columns()) + len(part_columns(every))
    f = build_features(synthetic_games())
    assert not f[part_columns(every)].isna().any().any()


def test_a_named_team_changes_the_shares_through_the_live_chain():
    games = synthetic_games()
    fixtures = pd.DataFrame([{"fixture_id": "next", "season": 2025, "round_number": 7, "is_final": False,
                              "date": pd.Timestamp(2025, 6, 1), "home_team": "A", "away_team": "B",
                              "home_win_prob": 0.6}])

    def shares(named):
        sheet = pd.DataFrame({"fixture_id": "next", "team": "A", "player_id": named,
                              "position": [{"A0": "RK", "A1": "C", "A2": "FF", "A3": "CHB", "A4": "INT"}[p]
                                           for p in named], "team_status": FINAL_TEAM})
        upcoming = upcoming_frame(build_roster(games, fixtures, sheet))
        rows = build_features(combine(games, upcoming))
        return rows.query("game_key == 'next' and team == 'A'").set_index("player_id")

    full = shares(["A0", "A1", "A2", "A3", "A4"])
    assert full.loc["A0", "cl_adj"] == pytest.approx(0.25)
    without_c = shares(["A0", "A2", "A3", "A4"])
    assert without_c.loc["A0", "cl_share"] == pytest.approx(0.25)
    assert without_c.loc["A0", "cl_adj"] == pytest.approx(1.0)
