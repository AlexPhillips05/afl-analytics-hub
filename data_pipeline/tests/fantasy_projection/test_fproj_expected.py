import numpy as np
import pandas as pd

from fantasy.roster import EXPECTED, build_roster
from fantasy_projection.availability import AvailabilityModel
from fantasy_projection.expected import expected_players
from tests.fantasy_projection.helpers_injury import injured_out


class ShareChance:
    """A stub estimator: chance of playing = his recency-weighted share of club games (design column 4)."""
    def predict_proba(self, x):
        share = x[:, 4]
        return np.column_stack([1 - share, share])


class StreakChance:
    """A stub estimator that, like the fitted model, reads any missed streak (design columns 0-3) as a likely miss."""
    def predict_proba(self, x):
        p = np.where(x[:, :4].any(axis=1), 0.2, 0.9)
        return np.column_stack([1 - p, p])


def _games():
    rows = []
    for rnd in range(1, 5):
        day = pd.Timestamp(2026, 4, 1) + pd.Timedelta(days=7 * rnd)
        for team, opp in (("A", "B"), ("B", "A")):
            key = f"g{rnd}"
            players = {"A": ["a1", "a2"], "B": ["traded", "b1"]}[team]
            if team == "A" and rnd == 4:
                players = ["a1"]           # a2 missed the last game
            for pid in players:
                rows.append(dict(game_key=key, player_id=pid, team=team, opponent=opp, season=2026, round_number=rnd,
                                 date=day, is_final=False, played=True,
                                 position="RK" if pid == "a1" else "C" if pid != "traded" else "HBFL"))
    return pd.DataFrame(rows).assign(fantasy_points=70.0)


LISTS = pd.DataFrame({"season": 2027, "team": ["A", "A", "A", "A", "A", "B"],
                      "player_id": ["a1", "a2", "traded", "rookie", "unknown", "b1"]})


def test_a_club_list_ranked_by_chance_with_traded_and_new_players():
    model = AvailabilityModel(8.0, ShareChance())
    out = expected_players(_games(), LISTS, {}, 2027, "2027-03-01", ["A", "B"], model, None,
                           {"rookie": ["RUC"]}, size=4)
    # The traded player is at his new club (his old club's games count for his share); the rookie never named on field
    # takes his fantasy position's spot; a player with no position at all is left out.
    assert out["A"] == [("a1", "RK"), ("traded", "HBFL"), ("a2", "C"), ("rookie", "RK")]
    assert out["B"] == [("b1", "C")]
    assert [p for p, _ in expected_players(_games(), LISTS, {}, 2027, "2027-03-01", ["A"], model, None, {},
                                           size=2)["A"]] == ["a1", "traded"]


def test_before_the_season_a_missed_streak_at_last_season_end_does_not_drop_him():
    model = AvailabilityModel(8.0, StreakChance())
    pre = expected_players(_games(), LISTS, {}, 2027, "2027-03-01", ["A"], model, None, {}, size=3)
    assert [p for p, _ in pre["A"]] == ["a1", "traded", "a2"]           # by share: a2 missed only the last game
    # Once the club has played this season, the model's chance decides: a2, who missed round 1, falls behind the two
    # who played it.
    games = _games()
    r1 = games[(games["season"] == 2026) & (games["round_number"] == 1) & (games["player_id"].isin(["a1", "traded"]))]
    r1 = r1.assign(season=2027, game_key="h1", date=pd.Timestamp(2027, 3, 14), team="A")
    lists = pd.concat([LISTS, pd.DataFrame({"season": [2027], "team": ["A"], "player_id": ["late"]})])
    after = expected_players(pd.concat([games, r1]), lists, {}, 2027, "2027-03-18", ["A"], model, None,
                             {"late": ["MID"]}, size=4)
    assert [p for p, _ in after["A"]][:2] == ["a1", "traded"] and "a2" in [p for p, _ in after["A"]][2:]
    # A player the injury list rules out drops to the bottom pre-season.
    hurt = expected_players(_games(), LISTS, {}, 2027, "2027-03-01", ["A"], model, injured_out("a1", season=2027),
                            {}, size=3)
    assert [p for p, _ in hurt["A"]] == ["traded", "a2", "a1"]


def test_build_roster_uses_the_expected_players_and_falls_back_without_them():
    fixture = pd.DataFrame([{"fixture_id": "f1", "season": 2027, "round_number": 1, "is_final": False,
                             "date": pd.Timestamp(2027, 3, 12), "home_team": "A", "away_team": "B",
                             "home_win_prob": 0.6}])
    empty = pd.DataFrame(columns=["fixture_id", "team", "player_id", "position", "team_status"])
    roster = build_roster(_games(), fixture, empty, {"A": [("traded", "HBFL"), ("a1", "RK")]})
    a = roster[roster["team"] == "A"].set_index("player_id")
    assert list(a.index) == ["traded", "a1"] and (a["status"] == EXPECTED).all()
    assert a.loc["traded", "position"] == "HBFL"
    # B has no expected players: its recent players (last season's, as 2027 hasn't started).
    assert sorted(roster.loc[roster["team"] == "B", "player_id"]) == ["b1", "traded"]
