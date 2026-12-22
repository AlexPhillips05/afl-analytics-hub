import numpy as np
import pandas as pd
import pytest

from trends.measures import (MEASURES, as_of_rounds, game_values, measures_json, next_games_target, trend_rows)


def _pm(rows):
    """Minimal read_player_matches() rows: (match, season, round, final, date, team, player, position, tog, points,
    cbas, kick_ins, hitouts)."""
    out = []
    for m, s, r, fin, d, team, p, pos, tog, fp, cba, ki, ho in rows:
        rec = {"match_id": m, "season": s, "round_number": r, "is_final": fin, "date": d, "team": team,
               "player_id": p, "position": pos, "time_on_ground": tog, "fantasy_points": fp,
               "centre_bounce_attendances": cba, "kick_ins": ki, "hitouts": ho}
        for stat in ("disposals", "kicks", "handballs", "marks", "tackles", "contested_possessions", "clearances",
                     "inside_50s", "metres_gained", "intercepts", "goals"):
            rec[stat] = 1.0
        out.append(rec)
    return pd.DataFrame(out)


def test_shares_use_the_team_total_and_finals_and_zero_tog_are_dropped():
    pm = _pm([
        ("g1", 2027, 1, False, "2027-03-20", "Sydney", "a", "C", 80, 100, 30, 2, 10),
        ("g1", 2027, 1, False, "2027-03-20", "Sydney", "b", "FB", 90, 60, 10, 6, 0),
        ("g1", 2027, 1, False, "2027-03-20", "Sydney", "c", "INT", 0, 0, 0, 0, 0),     # didn't play
        ("g2", 2027, 25, True, "2027-09-01", "Sydney", "a", "C", 80, 150, 40, 0, 0),   # a final
    ])
    g = game_values(pm)
    assert list(g["player_id"]) == ["a", "b"]
    a = g[g["player_id"] == "a"].iloc[0]
    assert a["cba_share"] == pytest.approx(30 / 40 * 4) and a["kick_in_share"] == pytest.approx(2 / 8)
    assert a["hitout_share"] == 1.0 and a["line"] == "mid"
    assert g[g["player_id"] == "b"].iloc[0]["hitout_share"] == 0.0                  # 0 of 10: a real zero
    pm2 = _pm([("g3", 2020, 1, False, "2020-03-20", "Sydney", "a", "C", 80, 90, np.nan, np.nan, 0)])
    assert np.isnan(game_values(pm2).iloc[0]["cba_share"])                          # no data: missing, not 0


def _season(points, tog=80.0, player="a", season=2027):
    """One player's season: game i in round i + 1."""
    return pd.DataFrame({"player_id": player, "team": "Sydney", "season": season,
                         "round_number": np.arange(1, len(points) + 1),
                         "date": pd.date_range(f"{season}-03-20", periods=len(points), freq="7D"),
                         "line": "mid", **{m: 1.0 for m in MEASURES}}).assign(
        fantasy_points=np.asarray(points, float), time_on_ground=tog)


def test_trend_rows_window_season_and_listing_rule():
    games = pd.concat([_season([60] * 5 + [90] * 5), _season([70] * 7, player="b"),
                       _season([70] * 10, tog=40.0, player="c")], ignore_index=True)
    rows = trend_rows(games, 2027, 10, 5)
    assert list(rows["player_id"]) == ["a", "b"]                     # c: TOG 40% < 50%
    r = rows.iloc[0]
    assert r["games"] == 10 and r["season_fantasy_points"] == 75.0 and r["recent_fantasy_points"] == 90.0
    after6 = trend_rows(games, 2027, 6, 3)                           # only rounds 1-6 count
    assert after6.iloc[0]["season_fantasy_points"] == pytest.approx((60 * 5 + 90) / 6)
    assert as_of_rounds(games, 2027) == list(range(1, 11))


def test_preseason_reads_last_season_as_it_finished():
    games = _season([50] * 4 + [80] * 6, season=2026)
    r = trend_rows(games, 2027, -1, 5).iloc[0]
    assert r["season_fantasy_points"] == 68.0 and r["recent_fantasy_points"] == 80.0


def test_target_needs_the_full_next_five():
    games = pd.concat([_season(list(range(10, 140, 10))), _season([50] * 9, player="b")], ignore_index=True)
    t = next_games_target(games, 2027, 8)
    assert t.to_dict() == {"a": 110.0}                               # rounds 9-13: 90..130; b has one game left


def test_measures_json_keeps_missing_as_none():
    row = pd.Series({**{f"season_{m}": 1.0 for m in MEASURES}, **{f"recent_{m}": 2.0 for m in MEASURES}})
    row["season_cba_share"] = np.nan
    out = measures_json(row)
    assert out["fantasy_points"] == [1.0, 2.0] and out["cba_share"] == [None, 2.0] and len(out) == len(MEASURES)


def test_third_game_is_listed_with_last_seasons_games_in_the_baseline():
    last = _season(list(range(10, 210, 10)), season=2026)                   # 20 games: 10..200, last 5: 160..200
    now = _season([90, 90, 120], season=2027)
    rows = trend_rows(pd.concat([last, now], ignore_index=True), 2027, 3, 5)
    r = rows.iloc[0]
    assert r["games"] == 3 and r["prior_games"] == 5                        # N + 3 - n = 5 + 3 - 3
    assert r["season_fantasy_points"] == pytest.approx((160 + 170 + 180 + 190 + 200 + 90 + 90 + 120) / 8)
    assert r["recent_fantasy_points"] == pytest.approx(100.0)                # min(N, n) = 3 games
    assert r["last_round"] == 3 and r["games_missed"] == 0


def test_prior_games_come_from_any_club_and_stop_at_what_he_has():
    last = _season([50, 60], season=2026).assign(team="Geelong")            # only 2 games last season
    now = _season([80] * 4, season=2027)
    r = trend_rows(pd.concat([last, now], ignore_index=True), 2027, 4, 5).iloc[0]
    assert r["prior_games"] == 2                                            # wanted 4, he has 2
    assert r["season_fantasy_points"] == pytest.approx((50 + 60 + 320) / 6)


def test_rookie_listed_from_his_third_game_without_prior_games():
    games = pd.concat([_season([70, 80], player="r"), _season([70, 80, 90], player="s")], ignore_index=True)
    rows = trend_rows(games, 2027, 3, 5)
    assert list(rows["player_id"]) == ["s"]                                 # r: 2 < MIN_GAMES
    r = rows.iloc[0]
    assert r["prior_games"] == 0 and r["season_fantasy_points"] == 80.0 and r["recent_fantasy_points"] == 80.0


def test_from_window_plus_three_games_last_season_is_not_used():
    last = _season([200] * 20, season=2026)
    now = _season([60] * 5 + [90] * 5, season=2027)
    with_last = trend_rows(pd.concat([last, now], ignore_index=True), 2027, 8, 5)
    without = trend_rows(now, 2027, 8, 5)
    assert with_last.iloc[0]["prior_games"] == 0
    pd.testing.assert_frame_equal(with_last, without)
    assert with_last.iloc[0]["season_fantasy_points"] == pytest.approx((60 * 5 + 90 * 3) / 8)


def test_listing_needs_season_tog_of_50():
    games = pd.concat([_season([70] * 3, tog=40.0, player="c"), _season([70] * 3, tog=60.0, player="d")],
                      ignore_index=True)
    assert list(trend_rows(games, 2027, 3, 5)["player_id"]) == ["d"]


def test_games_missed_counts_his_clubs_games_after_his_last_not_byes():
    # Club plays rounds 1-6 and 8 (bye in round 7); "a" plays rounds 1-6 only, "b" plays every club game.
    rounds = [1, 2, 3, 4, 5, 6, 8]
    b = _season([70] * 7, player="b").assign(round_number=rounds)
    a = _season([80] * 4, player="a")                                       # rounds 1-4
    rows = trend_rows(pd.concat([a, b], ignore_index=True), 2027, 8, 3).set_index("player_id")
    assert rows.loc["a", "last_round"] == 4 and rows.loc["a", "games_missed"] == 3   # rounds 5, 6, 8
    assert rows.loc["b", "games_missed"] == 0
    after6 = trend_rows(pd.concat([a, b], ignore_index=True), 2027, 6, 3).set_index("player_id")
    assert after6.loc["a", "games_missed"] == 2                             # up to the as-of round only


def test_preseason_last_round_and_games_missed_from_last_season_as_it_finished():
    rounds = list(range(1, 11))
    b = _season([70] * 10, player="b", season=2026).assign(round_number=rounds)
    a = _season([80] * 8, player="a", season=2026)                          # missed rounds 9 and 10
    rows = trend_rows(pd.concat([a, b], ignore_index=True), 2027, -1, 5).set_index("player_id")
    assert rows.loc["a", "prior_games"] == 0 and rows.loc["a", "last_round"] == 8
    assert rows.loc["a", "games_missed"] == 2 and rows.loc["b", "games_missed"] == 0


def test_preseason_still_needs_window_plus_three_games_last_season():
    games = pd.concat([_season([60] * 5, season=2026), _season([60] * 8, player="b", season=2026)],
                      ignore_index=True)
    assert list(trend_rows(games, 2027, -1, 5)["player_id"]) == ["b"]      # 5 games last season: not listed
