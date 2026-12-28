from datetime import date

import numpy as np
import pandas as pd

from fantasy.load import (GAME_COLUMNS, bench_era, combine, games_frame, position_group, quarter_factor,
                          upcoming_frame)
from fantasy.scoring import STATS


def _pm():
    base = dict(season=2026, round_number=1, is_final=False, date=date(2026, 3, 14), time_on_ground=80,
                kick_ins=0, centre_bounce_attendances=0, clearances=0, fantasy_points=50)
    stats = {s: 1 for s in STATS}
    return pd.DataFrame([
        {**base, **stats, "match_id": "m1", "team": "Sydney", "is_home": True, "player_id": "a", "position": "C"},
        {**base, **stats, "match_id": "m1", "team": "Geelong", "is_home": False, "player_id": "b", "position": "INT"},
    ])


def test_position_groups():
    assert [position_group(p) for p in ("BPL", "R", "RK", "HFFR", "INT", "SUB", "EMERG", None, "XX")] == [
        "back", "mid", "ruck", "forward", "bench", "bench", "emergency", None, None]


def test_eras():
    assert [bench_era(s) for s in (2019, 2020, 2021, 2025, 2026, 2027)] == [0, 0, 1, 1, 2, 2]
    assert quarter_factor(2020) == 0.8 and quarter_factor(2021) == 1.0


def test_games_frame_adds_opponent_and_team_win_prob():
    frame = games_frame(_pm(), {"m1": 0.7})
    assert list(frame.columns) == list(GAME_COLUMNS)
    assert frame["opponent"].tolist() == ["Geelong", "Sydney"]
    np.testing.assert_allclose(frame["team_win_prob"], [0.7, 0.3])
    assert frame["played"].all() and frame["game_key"].tolist() == ["m1", "m1"]


def test_missing_win_prob_is_nan_and_upcoming_rows_have_no_stats():
    history = games_frame(_pm(), {})
    assert history["team_win_prob"].isna().all()
    roster = history.loc[[0], ["season", "round_number", "is_final", "team", "opponent", "is_home", "player_id",
                               "position", "team_win_prob"]].assign(game_key="f2", date=pd.Timestamp(2026, 3, 21),
                                                                    status="expected")
    both = combine(history, upcoming_frame(roster))
    up = both[~both["played"]]
    assert len(both) == 3 and up["game_key"].tolist() == ["f2"]
    assert up[["time_on_ground", *STATS, "fantasy_points"]].isna().all().all()
    assert up["status"].tolist() == ["expected"]
