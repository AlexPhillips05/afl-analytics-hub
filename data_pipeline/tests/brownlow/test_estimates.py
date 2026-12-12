import pandas as pd

from brownlow.estimates import LIVE, Estimate, build_estimates, games_to_estimate


def _features():
    rows = []
    for mid, season, final, coaches in (("m1", 2027, False, 0), ("m2", 2027, False, None), ("m3", 2027, True, 0),
                                        ("m4", 2026, False, 0), ("m5", 2027, False, 0), ("m6", 2027, False, 0)):
        for pid in ("a", "b"):
            rows.append(dict(match_id=mid, season=season, is_final=final, player_id=pid, coaches_votes=coaches))
    return pd.DataFrame(rows)


def test_only_new_home_and_away_games_with_coaches_votes_and_a_fixture():
    fixture_ids = {"m1": "f1", "m2": "f2", "m3": "f3", "m4": "f4", "m5": "f5"}       # m6 has no fixture
    todo, awaiting = games_to_estimate(_features(), 2027, fixture_ids, done_fixtures={"f5"})
    f = _features()
    assert sorted(f.loc[todo, "match_id"].unique()) == ["m1"]
    assert awaiting == ["m2"]


def test_estimates_skip_matches_without_a_fixture():
    pf = pd.DataFrame({"match_id": ["m1", "m9"], "player_id": ["a", "b"], "p3": [0.5, 0.1], "p2": [0.2, 0.1],
                       "p1": [0.1, 0.1], "expected_votes": [2.0, 0.6]})
    rows, missing = build_estimates(pf, {"m1": "f1"}, LIVE, "v1")
    assert rows == [Estimate("f1", "a", LIVE, 0.5, 0.2, 0.1, 2.0, "v1")]
    assert missing == ["m9"]
