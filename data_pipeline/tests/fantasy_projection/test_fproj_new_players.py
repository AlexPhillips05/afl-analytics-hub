"""New players' averages and shares of games."""
from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from fantasy_projection.aging import AgeCurve
from fantasy_projection.new_players import (NewPlayerBlend, NewPlayerData, NewPlayers, Settings, blend_average,
                                            blend_chance, just_picked, new_player_chance, next_game_multipliers,
                                            player_rows, project, with_shares)

ROUNDS, DRAFTEES = 10, 20


def _world(last=2021, effect="pick", games_of=lambda i, good: round(2 + 7 * good), practice=None):
    """Two clubs of 20 regulars averaging 70. Each season 20 draftees arrive: early picks (or, with effect "form", good
    under-18s) score more and play more. `games_of` sets a draftee's games; `practice` marks draftees with a
    practice row."""
    rng = np.random.default_rng(1)
    games, lists, drafts, form, dob, practice_rows = [], [], [], [], {}, []

    def play(s, pid, team, mean, n):
        games.extend({"game_key": f"{s}-{r}", "season": s, "round_number": r, "is_final": False, "played": True,
                      "date": pd.Timestamp(s, 4, 1) + pd.Timedelta(days=7 * r), "team": team, "player_id": pid,
                      "position": "C", "time_on_ground": 80.0, "fantasy_points": mean + rng.normal(0, 5)}
                     for r in range(1, n + 1))

    for s in range(2012, last + 1):
        for i in range(40):
            lists.append((s, "AB"[i % 2], f"old{i}"))
            play(s, f"old{i}", "AB"[i % 2], 70, ROUNDS)
        for i in range(DRAFTEES if s >= 2013 else 0):
            pid, good = f"d{s}-{i}", 1 - i / DRAFTEES
            lists.append((s, "AB"[i % 2], pid))
            drafts.append((pid, s - 1, "national", i + 1 if effect == "pick" else int(rng.integers(1, 90))))
            form.append(("U18B", s - 1, pid, 12, 60 + 40 * good if effect == "form" else 80.0))
            dob[pid] = f"{s - 19}-01-01"
            if practice and practice(i):
                practice_rows.append((s, pid, 70.0, 80.0))
            play(s, pid, "AB"[i % 2], 35 + 40 * good, games_of(i, good))
    lists = pd.DataFrame(lists, columns=["season", "team", "player_id"])
    return NewPlayerData(pd.DataFrame(games), lists, dob,
                         pd.DataFrame(drafts, columns=["player_id", "year", "kind", "pick"]),
                         lists[["season", "player_id"]].assign(afl_position="MIDFIELDER"),
                         pd.DataFrame(form, columns=["competition", "season", "player_id", "games", "average"]),
                         pd.DataFrame(practice_rows, columns=["season", "player_id", "points", "tog"]))


def test_early_picks_are_projected_to_score_and_play_more():
    out = project(_world(), 2021).rows
    assert set(out.index) == {f"d2021-{i}" for i in range(DRAFTEES)}
    first, late = out.loc["d2021-0"], out.loc["d2021-19"]
    assert first["average"] > late["average"] + 15 and first["share"] > late["share"] + 0.3


def test_only_earlier_seasons_are_used():
    data = _world()
    now = data.games["season"] >= 2021
    changed = replace(data, games=data.games.assign(fantasy_points=data.games["fantasy_points"].mask(now, 500.0)))
    pd.testing.assert_frame_equal(project(data, 2021).rows, project(changed, 2021).rows)


def test_form_counts_only_when_its_group_is_on_and_nothing_without_it():
    data = _world(effect="form")
    plain, with_form = project(data, 2021).rows, project(data, 2021, Settings(("basics", "form"))).rows
    gap = lambda rows: rows.loc["d2021-0", "average"] - rows.loc["d2021-19", "average"]
    assert abs(gap(plain)) < 12 and gap(with_form) > 20
    none = replace(data, form=data.form[data.form["season"] != 2020])
    pd.testing.assert_frame_equal(project(none, 2021, Settings(("basics", "form"))).rows, plain)


def test_a_later_draft_entry_is_not_known_yet():
    data = _world()
    late = pd.DataFrame([("d2021-19", 2021, "national", 1)], columns=data.drafts.columns)
    kept = data.drafts[data.drafts["player_id"] != "d2021-19"]
    rows = player_rows(replace(data, drafts=pd.concat([kept, late])), 2021)
    assert "d2021-19" not in set(rows["player_id"])          # listed during the season: left out of it


def test_experienced_players_and_those_listed_from_the_start_are_left_out():
    rows = player_rows(_world(), 2021)
    assert not rows["player_id"].str.startswith("old").any() and (rows["career"] <= 5).all()


def test_no_draft_entries_gives_nothing():
    data = _world()
    assert project(replace(data, drafts=data.drafts.iloc[:0]), 2021).rows.empty


def test_average_fades_with_his_own_games():
    np.testing.assert_allclose(blend_average([60, 60, 60], [40, 40, np.nan], [0, 5, 0], 5.0), [40, 50, 60])
    players = pd.DataFrame({"age": 25.0, "proj_avg": [60.0, 60.0, np.nan], "new_average": [40.0, np.nan, 40.0],
                            "career_games": [0, 0, 0]})
    np.testing.assert_allclose(NewPlayerBlend(AgeCurve(), 5.0).for_players(players), [40 / 60, 1, 1])


def test_chance_fades_with_the_clubs_games_not_his():
    out = blend_chance([0.1, 0.1, 0.1], [0.8, 0.8, np.nan], [0, 1000, 0], 4.0)
    assert out[0] == pytest.approx(0.8) and out[1] == pytest.approx(0.1, abs=0.01) and out[2] == 0.1


def test_a_later_rookie_entry_does_not_remove_a_first_year_player():
    data = _world()
    rookie = pd.DataFrame([("d2021-19", 2021, "rookie", 1)], columns=data.drafts.columns)
    later = replace(data, drafts=pd.concat([data.drafts, rookie], ignore_index=True))
    assert "d2021-19" in set(player_rows(later, 2021)["player_id"])
    pd.testing.assert_frame_equal(project(later, 2021).rows, project(data, 2021).rows)


def test_a_mid_season_draftee_with_an_earlier_list_season_is_left_out():
    data = _world()
    games = [{"game_key": f"2020-{r}", "season": 2020, "round_number": r, "is_final": False, "played": True,
              "date": pd.Timestamp(2020, 4, 1) + pd.Timedelta(days=7 * r), "team": "A", "player_id": "mid1",
              "position": "C", "time_on_ground": 80.0, "fantasy_points": 60.0} for r in (1, 2)]
    data = replace(data,
                   games=pd.concat([data.games, pd.DataFrame(games)], ignore_index=True),
                   lists=pd.concat([data.lists, pd.DataFrame([(2020, "A", "mid1"), (2021, "A", "mid1")],
                                                             columns=data.lists.columns)], ignore_index=True),
                   drafts=pd.concat([data.drafts, pd.DataFrame([("mid1", 2019, "national", 40),
                                                                ("mid1", 2021, "mid_season", 60)],
                                                               columns=data.drafts.columns)], ignore_index=True))
    assert "mid1" not in set(player_rows(data, 2021)["player_id"])
    no_mid = replace(data, drafts=data.drafts[data.drafts["kind"] != "mid_season"])
    assert "mid1" in set(player_rows(no_mid, 2021)["player_id"])


def test_a_position_that_scores_less_is_projected_lower():
    base = _world()
    mf = {f"d{s}-{i}" for s in range(2013, 2022) for i in range(0, DRAFTEES, 3)}
    games = base.games.assign(fantasy_points=base.games["fantasy_points"] - 25.0 * base.games["player_id"].isin(mf))
    positions = base.positions.assign(
        afl_position=base.positions["player_id"].isin(mf).map({True: "MEDIUM_FORWARD", False: "MIDFIELDER"}))
    data = replace(base, games=games, positions=positions)
    assert project(data, 2021).rows.loc["d2021-3", "average"] < project(base, 2021).rows.loc["d2021-3", "average"] - 20


def test_a_blank_position_gets_no_position_effect():
    data = _world()
    one = data.positions.assign(afl_position=data.positions["afl_position"].mask(
        (data.positions["season"] == 2021) & (data.positions["player_id"] == "d2021-3")))
    none = data.positions.assign(afl_position=data.positions["afl_position"].mask(data.positions["season"] == 2021))
    blank = project(replace(data, positions=one), 2021).rows.loc["d2021-3"]
    absent = project(replace(data, positions=none), 2021).rows.loc["d2021-3"]
    assert blank["average"] == pytest.approx(absent["average"]) and blank["share"] == pytest.approx(absent["share"])


def test_practice_missed_is_set_for_a_club_mate_who_played_and_not_where_the_club_has_no_practice():
    data = replace(_world(), practice=pd.DataFrame([(2021, "old0", 70.0, 80.0), (2021, "old2", 70.0, 80.0),
                                                    (2021, "d2021-4", 70.0, 80.0)],
                                                   columns=["season", "player_id", "points", "tog"]))
    missed = player_rows(data, 2021).set_index("player_id")["practice_missed"]
    assert missed["d2021-0"] == 1.0 and missed["d2021-2"] == 1.0     # club A's players played, these did not
    assert missed["d2021-1"] == 0.0 and missed["d2021-4"] == 0.0     # club B has no practice rows; d2021-4 played


def test_a_player_who_missed_practice_is_projected_to_play_less_with_the_group():
    world = _world(games_of=lambda i, good: 10 if i % 4 == 0 else (2 if i % 4 == 2 else 6),
                   practice=lambda i: i % 4 == 0)
    plain = project(world, 2021).rows
    grouped = project(world, 2021, Settings(("basics", "practice"))).rows
    assert grouped.loc["d2021-2", "share"] < plain.loc["d2021-2", "share"] - 0.05


def test_a_club_with_no_games_that_season_does_not_reach_the_fit():
    data = _world()
    ghost = pd.DataFrame([(2016, "C", f"ghost{k}") for k in range(5)], columns=data.lists.columns)
    with_ghost = replace(data, lists=pd.concat([data.lists, ghost], ignore_index=True))
    pd.testing.assert_frame_equal(project(with_ghost, 2021).rows, project(data, 2021).rows)


def test_nothing_dated_in_or_after_the_season_is_used_beyond_the_list_practice_and_positions():
    data = _world()
    games = data.games.assign(fantasy_points=data.games["fantasy_points"].mask(data.games["season"] >= 2021, 500.0))
    ids = [p for p in data.lists.loc[data.lists["season"] == 2021, "player_id"] if p.startswith("d")]
    form = pd.concat([data.form, pd.DataFrame([("U18B", 2021, p, 12, 999.0) for p in ids],
                                              columns=data.form.columns)], ignore_index=True)
    rookies = pd.DataFrame([(p, 2021, "rookie", 1) for p in ids] + [("d2021-0", 2022, "national", 1)],
                           columns=data.drafts.columns)
    future = replace(data, games=games, form=form, drafts=pd.concat([data.drafts, rookies], ignore_index=True))
    pd.testing.assert_frame_equal(project(future, 2021).rows, project(data, 2021).rows)


def test_next_game_multiplier_stops_after_the_games_its_check_covers():
    players = pd.DataFrame({"new_average": [60.0, 60.0], "career_games": [5, 6]})
    five, six = next_game_multipliers([50.0, 50.0], players, 10.0, 2027)
    assert five > 1 and six == 1


def _picked_frame(**changes):
    """A player who debuted in his club's last game (the 4th of the season), the next game ahead."""
    return pd.DataFrame([{"new_share": 0.2, "new_k": 2.0, "new_boost": 0.9, "club_played": 4, "missed": 0,
                          "season_games": 1, "h": 1, **changes}])


def _odds(p):
    return np.log(p / (1 - p))


def test_a_new_player_just_picked_is_boosted_and_not_pulled():
    def added(**changes):
        return _odds(new_player_chance(np.array([0.6]), _picked_frame(**changes))[0]) - _odds(0.6)
    assert added() == pytest.approx(0.9)                                    # a debutant one game ago
    assert added(season_games=4) == pytest.approx(0.9 / 4)                  # three games later
    assert [added(h=h) for h in (2, 3)] == pytest.approx([0.9 / 4, 0.9 / 9])
    assert new_player_chance(np.array([0.6]), _picked_frame(new_boost=0.0))[0] == 0.6       # only the pull dropped


def test_a_new_player_not_just_picked_is_pulled_as_before():
    pulled = blend_chance([0.6], [0.2], [4], 2.0)
    for changes in ({"missed": 1}, {"season_games": 0}, {"new_boost": np.nan}):
        np.testing.assert_array_equal(new_player_chance(np.array([0.6]), _picked_frame(**changes)), pulled)
    off = _picked_frame().drop(columns=["new_boost", "season_games"])       # a frame from before the step
    np.testing.assert_array_equal(new_player_chance(np.array([0.6]), off), pulled)
    assert pulled[0] < 0.6


def test_a_player_who_is_not_new_is_never_touched():
    frame = _picked_frame(new_share=np.nan)
    assert new_player_chance(np.array([0.6]), frame)[0] == 0.6 and not just_picked(frame).any()


def test_settings_saved_before_the_boost_leave_it_off():
    states = pd.DataFrame({"player_id": ["a", "b"]})
    rows = pd.DataFrame({"average": [50.0], "share": [0.3]}, index=["a"])
    old = Settings()
    object.__delattr__(old, "picked_boost")                                 # as an older file unpickles
    assert with_shares(states, NewPlayers(rows, old))["new_boost"].isna().all()
    assert with_shares(states, NewPlayers(rows, Settings(picked_boost=0.0)))["new_boost"].tolist() == [0.0, 0.0]
