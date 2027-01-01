"""The new-player model in the season projection."""
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import pandas as pd
import pytest

import project_fantasy
import replay_fantasy_season
from fantasy_projection import live
from fantasy_projection.aging import AgeCurve
from fantasy_projection.availability import chances_for, player_states
from fantasy_projection.calibration import Calibration, adjustment
from fantasy_projection.expected import expected_players
from fantasy_projection.new_players import (NewPlayerBlend, NewPlayers, Settings, blend_average, next_game_multipliers,
                                            with_shares)
from fantasy_projection.season import projection_inputs
from fantasy_projection.season_model import SeasonBlend, next_game_shift
from tests.fantasy_projection.helpers_injury import injured_out

# A new player all but certain to be picked, for the tests of what changes chances.
SURE = NewPlayers(pd.DataFrame({"average": [55.0], "share": [0.999999]}, index=["NEW"]), Settings(k_share=1e9))


def test_only_the_new_player_moves(world):
    args, kw = world.full_args["pos"], world.full_args["kw"]
    new = NewPlayers(pd.DataFrame({"average": [55.0], "share": [0.9]}, index=["NEW"]), Settings(k_share=1000.0))
    before, after = projection_inputs(*args, **kw), projection_inputs(*args, **kw, new_players=new)
    at = (before.players["player_id"] == "NEW").to_numpy()
    ahead = before.chance[at] > 0                            # not his bye
    assert (after.chance[at][ahead] > before.chance[at][ahead]).all()
    assert np.allclose(after.chance[~at], before.chance[~at])
    cal = Calibration(None, 0.1, AgeCurve(), "t", new_players=Settings())
    moved = adjustment(cal).for_players(after.players) * after.players["proj_avg"]
    np.testing.assert_allclose(moved[at], 55.0)
    np.testing.assert_allclose(moved[~at], after.players["proj_avg"][~at])


def test_nothing_changes_without_it(world):
    args, kw = world.full_args["pos"], world.full_args["kw"]
    empty = NewPlayers(pd.DataFrame(columns=["average", "share"], dtype=float), Settings())
    a, b = projection_inputs(*args, **kw), projection_inputs(*args, **kw, new_players=empty)
    np.testing.assert_array_equal(a.chance, b.chance)
    assert "new_average" not in b.players and with_shares(b.players, None) is b.players


def test_next_game_multipliers_and_the_season_models_shift_still_works():
    players = pd.DataFrame({"new_average": [40.0, np.nan, 5.0], "career_games": [0, 0, 0]})
    np.testing.assert_allclose(next_game_multipliers([60.0, 60.0, 60.0], players, 5.0, 2027), [40 / 60, 1.0, 0.4])
    p = pd.DataFrame({"player_id": ["a"], "age": 25.0, "proj_avg": [60.0], "games_so_far": [0], "season_model": [70.0],
                      "career_games": [50]})
    plain, both = (adjustment(Calibration(None, 0.1, AgeCurve(), "t", season_model=True, new_players=n))
                   for n in (None, Settings()))
    pd.testing.assert_series_equal(next_game_shift(p, plain, 2027), next_game_shift(p, both, 2027))


class _Reached(Exception):
    pass


@pytest.mark.parametrize("passed", [False, True])
def test_next_game_uses_the_model_only_if_it_passed_its_own_check(monkeypatch, passed):
    seen = {}

    def expected(*args, new_players=None, **kwargs):
        seen["new"] = new_players
        raise _Reached                                       # far enough: the rest of the run isn't under test

    def read(*args):
        seen["read"] = True

    fixtures = pd.DataFrame({"fixture_id": ["f"], "season": [2027], "home_team": ["A"], "away_team": ["B"]})
    cal = Calibration(None, 0.1, AgeCurve(), "t", new_players=Settings(), new_players_next=passed)
    drafts = SimpleNamespace(drafts=pd.DataFrame({"year": [2026]}), form=pd.DataFrame({"season": [2026]}))
    for name, value in {"load": None, "connect": SimpleNamespace(close=lambda: None),
                        "read_next_round_fixtures": fixtures, "read_raw_lineups": pd.DataFrame({"provider_id": []}),
                        "read_fixture_ids": {}, "lineup_frame": None, "upsert_players": None,
                        "read_player_matches": None, "games_frame": None, "load_calibration": cal,
                        "read_injury_reports": None, "injury_input": None, "read_club_lists": None,
                        "read_dates_of_birth": None, "read_latest_position_map": None}.items():
        monkeypatch.setattr(project_fantasy, name, lambda *a, _v=value, **k: _v)
    monkeypatch.setattr(project_fantasy, "expected_players", expected)
    monkeypatch.setattr(live, "read_new_player_data", lambda *a: read() or drafts)
    monkeypatch.setattr(live, "read_club_lists", lambda conn: None)
    monkeypatch.setattr(live, "read_dates_of_birth", lambda conn: None)
    monkeypatch.setattr(live, "project", lambda *a: SURE)
    with pytest.raises(_Reached):
        project_fantasy.main()
    assert seen == ({"read": True, "new": SURE} if passed else {"new": None})


def test_expected_players_picks_a_new_player_the_model_rates(world):
    model, availability, games, lists, dob, season, _, as_of, _ = world.full_args["pos"]
    pick = lambda new: [p for p, _ in expected_players(games[games["date"] <= as_of], lists, dob, season, as_of, ["A"],
                                                       availability, None, {"NEW": ["RUC"]}, size=1,
                                                       new_players=new)["A"]]
    assert pick(None) != ["NEW"] and pick(SURE) == ["NEW"]


def test_the_blend_sits_on_top_of_the_season_models():
    players = pd.DataFrame({"age": 25.0, "proj_avg": [60.0], "games_so_far": [0], "season_model": [80.0],
                            "new_average": [40.0], "career_games": [5]})
    inner = SeasonBlend(AgeCurve())
    season = players["proj_avg"].to_numpy() * inner.for_players(players)
    out = players["proj_avg"].to_numpy() * NewPlayerBlend(inner, 5.0).for_players(players)
    assert season[0] > 60                                    # the season model moved him first
    np.testing.assert_allclose(out, blend_average(season, [40.0], [5], 5.0))


def test_club_chances_still_add_up_and_the_injury_list_still_wins(world):
    _, availability, games, lists, dob, season, _, as_of, _ = world.full_args["pos"]
    filled = replace(availability, fill=True)
    states = player_states(games[games["date"] <= as_of], lists, dob, season, as_of, filled.half_life)
    states = states[states["team"] == "A"]
    next_game = pd.DataFrame({"team": ["A"], "game_key": ["next"], "h": [1]})
    places = len(states) - 1
    new_at = lambda ch: ch.loc[ch["player_id"] == "NEW", "chance"].iloc[0]
    plain = chances_for(filled, states, next_game, places=places)
    raised = chances_for(filled, with_shares(states, SURE), next_game, places=places)
    assert raised["chance"].sum() == pytest.approx(places) and new_at(raised) > new_at(plain)
    hurt = chances_for(filled, with_shares(states, SURE), next_game, injured_out("NEW"), places=places)
    assert new_at(hurt) == 0.0


@pytest.mark.parametrize("form_season, warned", [(2025, True), (2026, False)])
def test_live_warns_when_last_seasons_form_is_missing_but_not_practice(monkeypatch, capsys, form_season, warned):
    data = SimpleNamespace(drafts=pd.DataFrame({"year": [2026]}), form=pd.DataFrame({"season": [form_season]}),
                           practice=pd.DataFrame({"season": []}))
    monkeypatch.setattr(live, "read_new_player_data", lambda *a: data)
    monkeypatch.setattr(live, "read_club_lists", lambda conn: None)
    monkeypatch.setattr(live, "read_dates_of_birth", lambda conn: None)
    monkeypatch.setattr(live, "project", lambda *a: SURE)
    cal = Calibration(None, 0.1, AgeCurve(), "t", new_players=Settings(("basics", "form", "practice")))
    assert live.new_player_projection(None, cal, None, 2027) is SURE
    err = capsys.readouterr().err
    assert ("no 2026 state league" in err) == warned and "practice" not in err


def test_the_replay_stops_when_the_model_is_on_and_projects_no_one(monkeypatch, world):
    _, availability, games, lists, dob, season, *_ = world.full_args["pos"]
    empty = NewPlayers(pd.DataFrame(columns=["average", "share"], dtype=float), Settings())
    monkeypatch.setattr(replay_fantasy_season, "project", lambda *a: empty)
    with pytest.raises(ValueError, match="projects no one for 2025"):
        replay_fantasy_season._season_records(None, availability, games, lists, dob, (season,), None, None, None, None,
                                              False, False, new_players=(None, Settings()))


def test_the_replay_stops_when_a_source_the_model_uses_is_not_loaded(monkeypatch, world):
    _, availability, games, lists, dob, season, *_ = world.full_args["pos"]
    monkeypatch.setattr(replay_fantasy_season, "project", lambda *a: SURE)
    data = SimpleNamespace(form=pd.DataFrame({"season": [2024]}), practice=pd.DataFrame())
    with pytest.raises(ValueError, match="uses practice but none is loaded"):
        replay_fantasy_season._season_records(None, availability, games, lists, dob, (season,), None, None, None, None,
                                              False, False, new_players=(data, Settings(("basics", "form", "practice"))))
