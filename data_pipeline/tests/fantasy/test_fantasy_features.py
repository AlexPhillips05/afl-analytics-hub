import numpy as np
import pandas as pd
import pytest

from fantasy.absences import PARTS, part_columns
from fantasy.features import (COMMON_COLUMNS, DIRECT_COLUMNS, TOG_COLUMNS, build_features, matrix,
                              with_previous_positions)
from fantasy.load import combine, upcoming_frame
from fantasy.scoring import STATS
from tests.fantasy.helpers import synthetic_games

FEATURES = sorted(set(DIRECT_COLUMNS) | set(TOG_COLUMNS) | {"line", "fp_base", "games_played"})


def test_features_of_a_game_ignore_that_game_and_later_games():
    games = synthetic_games()
    last = games["game_key"] == "2025-m6"
    changed = games.copy()
    changed.loc[last, list(STATS)] *= 3
    changed.loc[last, "time_on_ground"] = 20.0
    changed.loc[last, "clearances"] = np.arange(last.sum(), dtype=float)
    a, b = build_features(games), build_features(changed)
    cols = [*FEATURES, *part_columns(PARTS)]
    pd.testing.assert_frame_equal(a[cols], b[cols])


def test_first_game_falls_back_to_the_role_prior():
    f = build_features(synthetic_games())
    first = f[(f["season"] == 2024) & (f["round_number"] == 1)]
    assert (first["no_history"] == 1).all() and (first["games_played"] == 0).all()
    np.testing.assert_allclose(first["short_kicks"], first["career_kicks"])
    assert first["fp_base"].isna().all()


def test_ruck_absent_when_first_choice_ruck_misses():
    games = synthetic_games()
    games = games[~((games["player_id"] == "A0") & (games["game_key"] == "2025-m5"))]
    f = build_features(games)
    a = f[f["team"] == "A"]
    assert (a.loc[a["game_key"] == "2025-m5", "ruck_absent"] == 1).all()
    assert (a.loc[a["game_key"] == "2025-m4", "ruck_absent"] == 0).all()


def test_opponent_concession_reflects_what_they_gave_up():
    games = synthetic_games()
    boost = (games["player_id"] == "A1") & (games["game_key"] != "2025-m6")
    games.loc[boost, "kicks"] += 30
    f = build_features(games).set_index(["game_key", "player_id"])
    # B conceded a lot of kicks to mids, so B's next mid opponent (A1) gets a higher index than A's (B1).
    assert f.loc[("2025-m6", "A1"), "opp_kicks"] > f.loc[("2025-m6", "B1"), "opp_kicks"] + 0.3


def test_upcoming_row_gets_the_same_features_as_a_played_row():
    games = synthetic_games()
    nxt = games[games["game_key"] == "2025-m6"].copy()
    nxt["game_key"], nxt["round_number"], nxt["date"] = "2025-m7", 7, nxt["date"] + pd.Timedelta(days=7)
    played = build_features(pd.concat([games, nxt], ignore_index=True))
    upcoming = build_features(combine(games, upcoming_frame(nxt.drop(columns=["played", "time_on_ground", *STATS,
                                                                                "kick_ins", "centre_bounce_attendances",
                                                                                "clearances", "fantasy_points"])
                                                           .assign(named_weight=1.0))))
    cols = [*(c for c in FEATURES if c not in ("ruck_absent",)), *part_columns(PARTS)]
    p = played[played["game_key"] == "2025-m7"].set_index("player_id")[cols].sort_index()
    u = upcoming[upcoming["game_key"] == "2025-m7"].set_index("player_id")[cols].sort_index()
    pd.testing.assert_frame_equal(p, u, check_dtype=False)


def test_2020_exposure_is_scaled_by_quarter_length():
    f = build_features(synthetic_games(seasons=(2019, 2020)))
    row = f[f["season"] == 2020].iloc[0]
    assert row["exposure"] == pytest.approx(row["time_on_ground"] * 0.8)


def test_previous_positions_replace_the_named_one():
    games = synthetic_games()
    games.loc[(games["player_id"] == "A1") & (games["game_key"] == "2025-m6"), "position"] = "INT"
    f = build_features(games)
    prev = with_previous_positions(f)
    row = (f["player_id"] == "A1") & (f["game_key"] == "2025-m6")
    assert f.loc[row, "is_bench"].item() == 1 and prev.loc[row, "is_bench"].item() == 0
    assert prev.loc[row, "line_mid"].item() == 1


def test_matrix_has_no_missing_values():
    f = build_features(synthetic_games())
    assert not np.isnan(matrix(f, DIRECT_COLUMNS)).any()
    assert set(COMMON_COLUMNS) <= set(f.columns)


def test_ruck_named_only_as_emergency_counts_as_absent():
    games = synthetic_games()
    nxt = games[games["game_key"] == "2025-m6"].copy()
    nxt["game_key"], nxt["round_number"], nxt["date"] = "2025-m7", 7, nxt["date"] + pd.Timedelta(days=7)
    nxt.loc[nxt["player_id"] == "A0", "position"] = "EMERG"
    upcoming = build_features(combine(games, upcoming_frame(nxt.drop(columns=["played", "time_on_ground", *STATS,
                                                                              "kick_ins", "centre_bounce_attendances",
                                                                              "fantasy_points"]))))
    rows = upcoming[upcoming["game_key"] == "2025-m7"]
    assert (rows.loc[rows["team"] == "A", "ruck_absent"] == 1).all()
    assert (rows.loc[rows["team"] == "B", "ruck_absent"] == 0).all()
