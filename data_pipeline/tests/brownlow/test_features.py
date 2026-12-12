import numpy as np
import pandas as pd
import pytest

from brownlow.features import CANDIDATE_GROUPS, CORE, build_features, model_rows, training_rows
from brownlow.load import PLAYER_STATS


def _row(match_id, season, team, player_id, team_score=80, opp_score=70, votes=0, coaches=0, is_final=False, **stats):
    row = dict(match_id=match_id, season=season, round_number=1, is_final=is_final, team=team, player_id=player_id,
               given_name="A", surname=player_id, position="C", captain=False, time_on_ground=80,
               team_score=team_score, opp_score=opp_score, coaches_votes=coaches, brownlow_votes=votes)
    row.update({s: 1 for s in PLAYER_STATS})
    row.update(stats)
    return row


def _game(match_id, season, votes=(3, 2, 1, 0), top_coaches=10, other_coaches=0, **kw):
    """Four players; p1 has 10 coaches votes. Pass top_coaches=None, other_coaches=None for a game without them."""
    return [
        _row(match_id, season, "Sydney", "p1", votes=votes[0], coaches=top_coaches, disposals=30,
             centre_clearances=3, **kw),
        _row(match_id, season, "Sydney", "p2", votes=votes[1], coaches=other_coaches, disposals=20,
             centre_clearances=1, **kw),
        _row(match_id, season, "Carlton", "p3", 70, 80, votes=votes[2], coaches=other_coaches, disposals=10,
             centre_clearances=0, **kw),
        _row(match_id, season, "Carlton", "p4", 70, 80, votes=votes[3], coaches=other_coaches, disposals=20,
             centre_clearances=0, **kw),
    ]


def test_every_feature_column_is_built():
    f = build_features(pd.DataFrame(_game("m1", 2020)))
    for col in CORE + [c for cols in CANDIDATE_GROUPS.values() for c in cols]:
        assert col in f.columns, col


def test_stats_are_z_scored_within_the_game():
    f = build_features(pd.DataFrame(_game("m1", 2020) + _game("m2", 2020)))
    z = f.loc[f["match_id"] == "m1", "z_disposals"].to_numpy()
    expected = (np.array([30, 20, 10, 20]) - 20) / np.std([30, 20, 10, 20])
    assert z == pytest.approx(expected)


def test_constant_or_missing_stats_give_zero():
    rows = _game("m1", 2020)
    for r in rows:
        r["spoils"] = None
    f = build_features(pd.DataFrame(rows))
    assert (f["z_spoils"] == 0).all() and (f["z_goals"] == 0).all()   # all null; all equal


def test_result_coaches_role_and_ranks():
    f = build_features(pd.DataFrame(_game("m1", 2020))).set_index("player_id")
    assert f.loc["p1", "won"] == 1 and f.loc["p3", "won"] == 0 and f.loc["p1", "margin"] == pytest.approx(10 / 60)
    assert f.loc["p1", "cv_10"] == 1 and f.loc["p2", ["cv_%d" % k for k in range(1, 11)]].sum() == 0
    assert f.loc["p1", "centre_clearance_share"] == pytest.approx(0.75) and f.loc["p3", "centre_clearance_share"] == 0
    assert f.loc["p1", "pos_mid"] == 1


def test_reputation_uses_only_earlier_seasons():
    rows = _game("a", 2019) + _game("b", 2020, votes=(0, 0, 3, 0)) + _game("c", 2021)
    f = build_features(pd.DataFrame(rows)).set_index(["match_id", "player_id"])
    assert f.loc[("a", "p1"), "prev_season_votes_pg"] == 0 and f.loc[("a", "p1"), "career_votes_pg"] == 0
    assert f.loc[("b", "p1"), "prev_season_votes_pg"] == 3 and f.loc[("b", "p1"), "career_votes_pg"] == 3
    assert f.loc[("c", "p1"), "prev_season_votes_pg"] == 0 and f.loc[("c", "p1"), "career_votes_pg"] == 1.5
    assert f.loc[("c", "p3"), "career_votes_pg"] == 2      # (1 + 3) / 2 games


def test_model_and_training_rows():
    rows = _game("m1", 2026, votes=(None,) * 4) + _game("m2", 2025) + _game("m3", 2025, is_final=True)
    rows += _game("m4", 2025, top_coaches=None, other_coaches=None)
    f = build_features(pd.DataFrame(rows))
    assert sorted(f.loc[model_rows(f), "match_id"].unique()) == ["m1", "m2"]
    assert sorted(f.loc[training_rows(f), "match_id"].unique()) == ["m2"]
