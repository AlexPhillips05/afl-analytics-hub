import pandas as pd

from db.trends import replace_trends
from tests.db.helpers import rows


def _setup(conn):
    with conn, conn.cursor() as cur:
        cur.execute("INSERT INTO teams (id, name, state) VALUES (1, 'Sydney', 'NSW'), (2, 'Geelong', 'VIC')")
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('a', 'Errol', 'Gulden'), ('b', 'X', 'Y')")
    return {"Sydney": 1, "Geelong": 2}


def _frame(pid="a", season=2027, after_round=3, window=5, impact=4.5, prior_games=0, last_round=3,
           games_missed=0):
    return pd.DataFrame([{
        "season": season, "after_round": after_round, "window": window, "player_id": pid, "team": "Sydney",
        "games": 9, "prior_games": prior_games, "last_round": last_round, "games_missed": games_missed, "season_fantasy_points": 80.0, "recent_fantasy_points": 95.0, "impact": impact, "unusual": 2.1,
        "drivers": [{"measure": "cba_share", "season": 0.2, "recent": 0.6, "contribution": 3.0}],
        "measures": {"fantasy_points": [80.0, 95.0], "cba_share": [0.2, 0.6], "kick_in_share": [None, None]},
    }])


def test_live_replaces_one_season_round_and_backtest_replaces_all(db_conn):
    team_ids = _setup(db_conn)
    replace_trends(db_conn, _frame("a"), "live", team_ids, "v1", season=2027, after_round=3)
    replace_trends(db_conn, _frame("b"), "live", team_ids, "v2", season=2027, after_round=3)    # replaces "a"
    replace_trends(db_conn, _frame("a", after_round=4), "live", team_ids, "v2", season=2027, after_round=4)
    replace_trends(db_conn, _frame("a", season=2025, impact=None), "backtest", team_ids, "bt")
    replace_trends(db_conn, _frame("b", season=2026, impact=None), "backtest", team_ids, "bt")  # replaces 2025
    assert rows(db_conn, "SELECT season, after_round, window_games, source, player_id, model_version, impact "
                         "FROM player_trends ORDER BY source, season, after_round") == [
        (2026, 3, 5, "backtest", "b", "bt", None), (2027, 3, 5, "live", "b", "v2", 4.5),
        (2027, 4, 5, "live", "a", "v2", 4.5)]
    (drivers, measures), = rows(db_conn, "SELECT drivers, measures FROM player_trends WHERE source = 'backtest'")
    assert drivers[0]["measure"] == "cba_share" and measures["kick_in_share"] == [None, None]


def test_recency_fields_are_stored(db_conn):
    team_ids = _setup(db_conn)
    replace_trends(db_conn, pd.concat([_frame("a", prior_games=5, last_round=3, games_missed=0),
                                       _frame("b", last_round=None, games_missed=2)]), "live", team_ids, "v1",
                   season=2027, after_round=3)
    assert rows(db_conn, "SELECT player_id, prior_games, last_round, games_missed FROM player_trends "
                         "ORDER BY player_id") == [("a", 5, 3, 0), ("b", 0, None, 2)]
