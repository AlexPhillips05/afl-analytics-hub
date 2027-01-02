import pandas as pd

import build_classic_seasons as script
from fantasy_classic.past import after_the_sheets, round_games


def _point():
    def player(i, *chances):
        return {"id": i, "positions": ["MID"], "price": 500_000, "gain": 1000,
                "games": [None if c is None else {"chance": c, "score": 80.0} for c in chances]}
    return {"after": 5, "rounds": [6, 7, 8], "magic": 9000.0, "players": [
        player("named", 0.7, 0.7, 0.6), player("left_out", 0.9, 0.8, None), player("bye", None, 0.5, 0.5),
        player("no_sheet", 0.4, 0.4, 0.4)]}


def test_the_sheets_decide_the_round_and_move_the_weeks_after():
    point = _point()
    teams = {"named": "A", "left_out": "A", "bye": "C", "no_sheet": "D"}
    later = {("named", 7): 0.91237, ("left_out", 7): 0.3}
    out = after_the_sheets(point, 6, teams, {"named"}, {"A", "B"}, later)
    chances = {p["id"]: [g and g["chance"] for g in p["games"]] for p in out["players"]}
    assert chances == {"named": [1.0, 0.9124, 0.6], "left_out": [0.0, 0.3, None], "bye": [None, 0.5, 0.5],
                       "no_sheet": [0.4, 0.4, 0.4]}
    assert out["players"][0]["games"][0]["score"] == 80.0 and out["players"][0]["gain"] == 1000
    assert {k: out[k] for k in ("after", "rounds", "magic")} == {k: point[k] for k in ("after", "rounds", "magic")}
    assert point == _point()                                                # the point passed in isn't changed


def _starts(*rows):
    return pd.DataFrame(rows, columns=["game_key", "season", "round_number", "team", "start_ms"])


def test_round_games_are_every_listed_players_start_and_time_on_ground():
    starts = _starts(("m1", 2025, 1, "A", 100), ("m1", 2025, 1, "B", 100), ("m0", 2025, 0, "A", 50),
                     ("m2", 2025, 2, "A", 300), ("m3", 2025, 2, "A", 200), ("m9", 2024, 1, "A", 1))
    lists = pd.DataFrame({"season": [2025, 2025, 2025, 2024], "team": ["A", "A", "C", "A"],
                          "player_id": ["a1", "a2", "c1", "old"]})
    games = pd.DataFrame([("m1", "A", "a1", 81.0), ("m1", "B", "unlisted", 40.0), ("m2", "A", "a1", 70.0),
                          ("m3", "A", "a2", 0.0), ("m0", "A", "a2", 60.0)],
                         columns=["game_key", "team", "player_id", "time_on_ground"])
    out = round_games(starts, lists, games, 2025)
    # Round 2: the first of the club's two games only. No Round 0, no club on a bye, no one from another season's list.
    assert out == {1: {"a1": [100, 81.0], "a2": [100, None], "unlisted": [100, 40.0]},
                   2: {"a1": [200, None], "a2": [200, 0.0]}}
    assert type(out[1]["a1"][0]) is int                                     # json can't write numpy's


def test_a_mistyped_flag_is_refused_before_anything_is_written(monkeypatch, capsys):
    monkeypatch.setattr(script, "connect", lambda: 1 / 0)
    monkeypatch.setattr(script.sys, "argv", ["x", "--trade"])
    assert script.main() == 1 and "Usage" in capsys.readouterr().err
