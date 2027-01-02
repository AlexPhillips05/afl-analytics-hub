import numpy as np
import pandas as pd
import pytest

from fantasy_projection.after_sheet import chances_after_sheet
from fantasy_projection.availability import (AvailabilityModel, _estimator, as_of_points, chances_for, club_games,
                                             design, player_states)
from fantasy_projection.calibration import Calibration
from fantasy_projection.injury_effect import InjuryInput, InjuryTable
from fantasy_projection.new_players import NewPlayers, Settings, blend_chance, with_shares
from fantasy_projection.replay import season_schedule
from fantasy_projection.season import schedule_team_games
from tests.fantasy_projection.test_fproj_availability import _world
from fit_fantasy_after_sheet import H, gate, season_rows, surprises

SEASON, SHEET_ROUND = 2024, 6
REGULARS = {"A0": 1.0, "A1": 1.0, "A2": 1.0, "A3": 1.0}


@pytest.fixture(scope="module")
def world():
    """_world() and an estimator that has learned a known rule: recent selection helps, being out now hurts. (Fitted on
    _world()'s ten players it would learn their quirks instead.)"""
    games, lists, dob = _world()
    rng, n = np.random.default_rng(1), 20000
    rows = pd.DataFrame({"missed": rng.choice([0, 0, 0, 1, 2, 4, 7], n), "share": rng.random(n),
                         "career_games": rng.integers(0, 60, n), "age": rng.uniform(20, 30, n),
                         "pre": rng.random(n) < 0.2, "last_games": rng.integers(0, 11, n),
                         "scoring": rng.uniform(40, 100, n), "h": rng.integers(1, 11, n)})
    odds = -1.5 + 4 * rows["share"] - 1.5 * (rows["missed"] > 0)
    played = rng.random(n) < 1 / (1 + np.exp(-odds))
    return games, lists, dob, _estimator().fit(design(rows, "v4"), played)


def _model(world, fill=False):
    return AvailabilityModel(8.0, world[3], "v4", fill)


def _history(world):
    games = world[0]
    return games[(games["season"] < SEASON) | (games["round_number"] < SHEET_ROUND)]


def _day(round_number):
    return pd.Timestamp(SEASON, 3, 1) + pd.Timedelta(days=7 * round_number)


def _schedule(rounds=range(SHEET_ROUND, 11)):
    """The sheet's round, still unplayed, and four more."""
    return pd.DataFrame([{"game_key": f"f{r}", "season": SEASON, "round_number": r, "date": _day(r), "home_team": "A",
                          "away_team": "B", "home_win_prob": 0.5} for r in rounds])


def _sheet(chances=REGULARS, team="A"):
    return pd.DataFrame({"game_key": f"f{SHEET_ROUND}", "team": team, "round_number": SHEET_ROUND,
                         "date": _day(SHEET_ROUND), "player_id": list(chances), "chance": list(chances.values())})


def _run(world, sheet, schedule=None, model=None, **kwargs):
    _, lists, dob, _ = world
    return chances_after_sheet(model or _model(world), _history(world), lists, dob, SEASON, sheet,
                               _schedule() if schedule is None else schedule, **kwargs)


def _of(out, player):
    return out[out["player_id"] == player].sort_values("h")["chance"].to_numpy()


def _without(player):
    return {p: c for p, c in REGULARS.items() if p != player}


def test_left_out_lowers_and_named_raises_the_weeks_after(world):
    games, lists, dob, _ = world
    model = _model(world)
    before = player_states(_history(world), lists, dob, SEASON, _day(SHEET_ROUND - 1), 8.0)
    before = before[before["player_id"].isin(["A1", "A4"])].merge(pd.DataFrame({"h": [2, 3, 4, 5]}), how="cross")
    now = before.assign(chance=model.chances(before))
    # A1 is a regular and A4 has been out since Round 3: a sheet moves them opposite ways.
    left_out, named = _run(world, _sheet(_without("A1"))), _run(world, _sheet({**REGULARS, "A4": 1.0}))
    assert len(_of(left_out, "A1")) == 4
    assert (_of(left_out, "A1") < _of(now, "A1")).all() and (_of(left_out, "A1") < _of(named, "A1")).all()
    assert (_of(named, "A4") > _of(now, "A4")).all() and (_of(named, "A4") > _of(left_out, "A4")).all()


def test_it_is_the_state_the_model_has_once_the_game_is_played(world):
    games, lists, dob, _ = world
    real = games[(games["season"] == SEASON) & (games["round_number"] == SHEET_ROUND)]
    sheet = pd.concat([_sheet({p: 1.0 for p in real.loc[real["team"] == t, "player_id"]}, t) for t in "AB"],
                      ignore_index=True)
    out = _run(world, sheet)
    played = pd.concat([_history(world), real.assign(fantasy_points=np.nan)])
    states = player_states(played, lists, dob, SEASON, _day(SHEET_ROUND), 8.0)
    assert states.set_index("player_id").loc["A4", "missed"] == 3           # Round 6's game is counted
    monday = states.merge(pd.DataFrame({"h": [1, 2, 3, 4]}), how="cross")
    monday["chance"] = _model(world).chances(monday)
    both = out.assign(h=out["h"] - 1).merge(monday, on=["team", "player_id", "h"], suffixes=("", "_monday"))
    assert len(both) == len(out) == len(monday) == 10 * 4
    np.testing.assert_allclose(both["chance"], both["chance_monday"], rtol=1e-12)


def test_an_interchange_name_is_between_the_two_by_his_chance(world):
    mixed = _run(world, _sheet({**REGULARS, "A1": 0.6}))
    named, left_out = _run(world, _sheet()), _run(world, _sheet(_without("A1")))
    np.testing.assert_allclose(_of(mixed, "A1"), 0.6 * _of(named, "A1") + 0.4 * _of(left_out, "A1"))
    assert (_of(named, "A1") - _of(left_out, "A1") > 0.01).all()
    for player in ("A0", "A4"):                                             # nobody else's moves
        np.testing.assert_allclose(_of(mixed, player), _of(named, player))


def test_an_emergency_counts_as_left_out(world):
    emergency, left_out = _run(world, _sheet({**REGULARS, "A1": 0.0})), _run(world, _sheet(_without("A1")))
    pd.testing.assert_frame_equal(emergency, left_out)
    assert (_of(emergency, "A1") < _of(_run(world, _sheet()), "A1")).all()


def test_chances_still_add_up_to_the_places(world):
    sheet = _sheet({**REGULARS, "A1": 0.6, "A4": 0.4})
    full = _run(world, sheet, model=_model(world, fill=True), places=3).groupby("game_key")["chance"].sum()
    assert len(full) == 4
    np.testing.assert_allclose(full, 3.0, atol=1e-5)
    plain = _run(world, sheet, places=3).groupby("game_key")["chance"].sum()
    assert ((plain - 3.0).abs() > 0.01).all()


def test_only_clubs_with_a_sheet_and_only_later_rounds(world):
    out = _run(world, _sheet())
    assert list(out.columns) == ["team", "player_id", "round_number", "game_key", "h", "chance", "sheet_round"]
    assert set(out["team"]) == {"A"} and set(out["player_id"]) == {f"A{i}" for i in range(5)}
    assert sorted(out["round_number"].unique()) == [7, 8, 9, 10] and (out["sheet_round"] == SHEET_ROUND).all()
    assert (out["game_key"] == "f" + out["round_number"].astype(str)).all()
    # A Round 4 game put back to later in the season isn't a later round.
    late = pd.concat([_schedule(), _schedule([4]).assign(date=_day(9) + pd.Timedelta(days=3))])
    assert sorted(_run(world, _sheet(), late)["round_number"].unique()) == [7, 8, 9, 10]


def test_a_bye_next_week_is_skipped(world):
    out = _run(world, _sheet(), _schedule([6, 8, 9, 10]))
    assert out[["round_number", "h"]].drop_duplicates().to_numpy().tolist() == [[8, 2], [9, 3], [10, 4]]
    full = _run(world, _sheet())                                            # the same chance by games ahead, not rounds
    np.testing.assert_allclose(_of(out, "A1"), _of(full, "A1")[:3])


def test_a_second_game_in_the_sheets_round_counts_as_a_game_ahead(world):
    twice = pd.concat([_schedule(), _schedule([6]).assign(game_key="f6b", date=_day(6) + pd.Timedelta(days=4))])
    out = _run(world, _sheet(), twice)
    assert out[["round_number", "h"]].drop_duplicates().to_numpy().tolist() == [[7, 3], [8, 4], [9, 5], [10, 6]]


def test_the_injury_list_still_covers_a_player_left_out_but_not_one_named(world):
    weeks = pd.array([2, 2], dtype="Int64")
    reports = pd.DataFrame({"season": SEASON, "player_id": ["A1", "A2"], "team": "A", "kind": "weeks",
                            "weeks_lo": weeks, "weeks_hi": weeks})
    injuries = InjuryInput(reports, InjuryTable({"weeks:out": 0.0, "weeks:after": 0.55}))
    sheet = _sheet(_without("A1"))
    out, plain = _run(world, sheet, injuries=injuries), _run(world, sheet)
    # Out for two games: the sheet's and the next. Then one "just after", then the model's own.
    np.testing.assert_allclose(_of(out, "A1"), [0.0, 0.55, *_of(plain, "A1")[2:]])
    np.testing.assert_allclose(_of(out, "A2"), _of(plain, "A2"))            # named, so the list is out of date
    assert (_of(plain, "A1") > 0).all()


def test_a_new_player_moves_towards_his_own_models_share(world):
    new = NewPlayers(pd.DataFrame({"average": [50.0], "share": [0.9]}, index=["A4"]), Settings(k_share=2.0))
    out, plain = _run(world, _sheet(), new_players=new), _run(world, _sheet())
    # Six club games played by then: the sheet's counts.
    np.testing.assert_allclose(_of(out, "A4"), blend_chance(_of(plain, "A4"), np.full(4, 0.9), np.full(4, 6), 2.0))
    np.testing.assert_allclose(_of(out, "A1"), _of(plain, "A1"))


def test_nothing_to_play_gives_no_rows(world):
    last_round = _run(world, _sheet(), _schedule([SHEET_ROUND]))
    finals = _run(world, _sheet(), _schedule().iloc[:0])                    # no home-and-away games left
    no_sheet = _run(world, _sheet().iloc[:0])
    for out in (last_round, finals, no_sheet):
        assert out.empty and "sheet_round" in out.columns


def _gate_rows():
    rng, n = np.random.default_rng(0), 12000
    named = rng.random(n) < 0.5
    true = np.where(named, 0.9, 0.3)
    return pd.DataFrame({"player_id": [f"p{i % 400}" for i in range(n)], "season": 2022 + np.arange(n) % 5,
                         "h": 2 + np.arange(n) % 5, "named": named, "old": 0.6, "new": true,
                         "played": (rng.random(n) < true).astype(float)})


def test_the_after_sheet_gate_wants_better_log_loss_and_honest_chances():
    rows = _gate_rows()
    named = rows["named"].to_numpy()
    result = gate(rows)
    assert result["passed"] and len(result["cells"]) == 6 and set(result["per_season"]) == set(range(2022, 2027))
    off = gate(rows.assign(new=np.where(named, 0.9, 0.45)))
    assert off["checks"]["better"] and not off["checks"]["calibrated"] and not off["passed"]
    assert not gate(rows.assign(old=rows["new"], new=0.6))["checks"]["better"]
    assert not gate(rows[named])["checks"]["calibrated"]                    # a missing group can't pass unseen


def test_one_bad_cell_fails_the_gate_but_later_games_are_not_a_mark():
    rows = _gate_rows()
    for h, calibrated in ((2, False), (4, False), (5, True)):
        cell = ((rows["h"] == h) & ~rows["named"]).to_numpy()
        assert gate(rows.assign(new=rows["new"] + 0.1 * cell))["checks"]["calibrated"] is calibrated


def test_surprises_are_regulars_left_out_and_outsiders_named():
    # The last two: today's chance of the sheet's own game decides, not the later game's (`old`).
    rows = pd.DataFrame({"named": [False, False, False, True, True, False, False, False, True],
                         "h": [2, 2, 2, 2, 2, 5, 3, 4, 4],
                         "now_chance": [0.5, 0.9, 0.49, 0.49, 0.5, 0.9, 0.8, 0.6, 0.6],
                         "old": [0.5, 0.9, 0.49, 0.49, 0.5, 0.9, 0.8, 0.4, 0.4],
                         "new": [0.3, 0.5, 0.1, 0.7, 0.9, 0.6, 0.6, 0.2, 0.7],
                         "played": [0.0, 1.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.0, 1.0]})
    out = surprises(rows)
    assert [(c["named"], c["h"], c["rows"]) for c in out] == [(False, 2, 2), (False, 3, 1), (False, 4, 1), (True, 2, 1)]
    assert [out[0][c] for c in ("actual", "old", "new")] == pytest.approx([0.5, 0.7, 0.4])


@pytest.fixture(scope="module")
def season_args(world):
    games, lists, dob, _ = world
    model = AvailabilityModel(8.0, world[3], "v4", True)
    weeks = pd.array([3, 3], dtype="Int64")
    day = games.loc[(games["season"] == SEASON) & (games["round_number"] == 5), "date"].max()
    reports = pd.DataFrame({"season": SEASON, "player_id": ["A1", "A4"], "team": "A", "kind": "weeks",
                            "weeks_lo": weeks, "weeks_hi": weeks, "updated_date": day})
    cal = Calibration(model, 0.0, None, "test", injury_table=InjuryTable({"weeks:out": 0.0, "weeks:after": 0.5}))
    return games, lists, dob, cal, reports


def _season_rows(args, games=None):
    _, lists, dob, cal, reports = args
    return season_rows(SEASON, args[0] if games is None else games, lists, dob, cal, reports, None)


def test_past_rows_hold_todays_chance_and_who_played(season_args):
    games, lists, dob, cal, reports = season_args
    rows = _season_rows(season_args)
    s = games[games["season"] == SEASON]
    assert set(rows["h"]) == set(H) and not rows.duplicated(["as_of", "player_id", "game_key"]).any()
    played = set(zip(s["round_number"], s["player_id"]))
    assert (rows["played"] == [float(k in played) for k in zip(rows["round_number"], rows["player_id"])]).all()
    assert (rows["named"] == [k in played for k in zip(rows["sheet_round"], rows["player_id"])]).all()
    assert (rows["h"] == rows["round_number"] - rows["sheet_round"] + 1).all()
    as_of = dict(as_of_points(club_games(games), SEASON))[5]
    schedule = season_schedule(games, SEASON, as_of, {})
    today = chances_for(cal.availability, player_states(games, lists, dob, SEASON, as_of, 8.0),
                        schedule_team_games(schedule), InjuryInput(reports, cal.injury_table), 23)
    both = rows[rows["as_of"] == as_of].merge(today, on=["player_id", "game_key", "h"])
    assert len(both) == 4 * lists[lists["season"] == SEASON]["player_id"].nunique()
    np.testing.assert_allclose(both["old"], both["chance"], rtol=1e-12)
    next_game = today[today["h"] == 1].set_index("player_id")["chance"]
    np.testing.assert_allclose(both["now_chance"], both["player_id"].map(next_game), rtol=1e-12)
    assert (both.loc[(both["player_id"] == "A1") & (both["h"] <= 3), "old"] == 0).all()     # the injury list is used
    # After the sheets: still used for A4, left out, but not for A1, who was named.
    covered = both[both["h"] <= 3].groupby("player_id")["new"]
    assert covered.max()["A4"] == 0 and covered.min()["A1"] > 0


def test_past_rows_use_nothing_from_after_the_sheets_round(season_args):
    games = season_args[0]
    rows = _season_rows(season_args)
    # What the sheet's round was scored, and who played and scored after it, can't be known.
    at = (games["season"] == SEASON) & (games["round_number"] >= 6)
    later = games.assign(fantasy_points=games["fantasy_points"].where(~at, 7.0))
    later = later[~(at & (later["round_number"] > 6) & later["player_id"].isin(["A1", "B2"]))]
    keys = ["player_id", "round_number", "old", "new", "named"]
    pair = [r.loc[r["sheet_round"] == 6, keys].reset_index(drop=True) for r in (rows, _season_rows(season_args, later))]
    assert len(pair[0])
    pd.testing.assert_frame_equal(*pair)


def test_a_postponed_games_club_has_no_sheet_that_round(season_args):
    """2025: two Opening Round games were put back, and came up before some clubs' next round."""
    games = season_args[0]
    day = games.loc[(games["season"] == SEASON) & (games["round_number"] == 6), "date"].min()
    first = (games["season"] == SEASON) & (games["round_number"] == 1)
    third = pd.DataFrame(games[(games["season"] == SEASON) & games["round_number"].isin([5, 6, 7, 8, 9])])
    others = third.assign(team=third["team"].map({"A": "C", "B": "D"}), game_key="x" + third["game_key"],
                          opponent=third["opponent"].map({"A": "C", "B": "D"}), player_id="x" + third["player_id"])
    moved = pd.concat([games.assign(date=games["date"].where(~first, day)), others], ignore_index=True)
    lists = pd.concat([season_args[1], others[["season", "team", "player_id"]].drop_duplicates()])
    rows = season_rows(SEASON, moved, lists, season_args[2], *season_args[3:], None)
    after5 = rows[rows["as_of"] == day - pd.Timedelta(days=1)]
    assert set(after5["team"]) == {"C", "D"} and set(after5["sheet_round"]) == {6}


def test_a_sheet_it_would_get_wrong_is_refused(world):
    games, lists, dob, _ = world
    second = _sheet().assign(game_key="f7", round_number=7, date=_day(7))
    with pytest.raises(ValueError, match="one game per club"):
        _run(world, pd.concat([_sheet(), second], ignore_index=True))
    # B's sheet is fine; A has nobody certain to play, so its game would be missing from the left-out case.
    unsure = pd.concat([_sheet({p: 0.5 for p in REGULARS}), _sheet({"B0": 1.0}, "B")], ignore_index=True)
    with pytest.raises(ValueError, match="chance 1"):
        _run(world, unsure)
    with pytest.raises(ValueError, match="history"):                        # Round 6 itself is already in it
        known = games[(games["season"] < SEASON) | (games["round_number"] <= SHEET_ROUND)]
        chances_after_sheet(_model(world), known, lists, dob, SEASON, _sheet(), _schedule())


def test_another_clubs_game_on_the_sheets_day_may_be_in_history(world):
    games, lists, dob, _ = world
    day = games[(games["season"] == SEASON) & (games["round_number"] == SHEET_ROUND) & (games["team"] == "B")]
    out = chances_after_sheet(_model(world), pd.concat([_history(world), day]), lists, dob, SEASON, _sheet(),
                              _schedule())
    pd.testing.assert_frame_equal(out, _run(world, _sheet()))


def test_a_debutant_on_the_sheet_is_boosted_as_he_will_be_after_the_game(world):
    games, lists, dob, _ = world
    lists = pd.concat([lists, pd.DataFrame([{"season": SEASON, "team": "A", "player_id": "N"}])], ignore_index=True)
    with_n = (games, lists, dob, world[3])
    new = NewPlayers(pd.DataFrame({"average": [50.0], "share": [0.2]}, index=["N"]),
                     Settings(k_share=2.0, picked_boost=0.9))
    out = _run(with_n, _sheet({**REGULARS, "N": 1.0}), new_players=new)
    real = games[(games["season"] == SEASON) & (games["round_number"] == SHEET_ROUND) & (games["team"] == "A")]
    side = real[real["player_id"].isin(REGULARS)]
    played = pd.concat([_history(world), side, side.iloc[:1].assign(player_id="N")])
    states = player_states(played.assign(fantasy_points=played["fantasy_points"].where(
        played["date"] < _day(SHEET_ROUND))), lists, dob, SEASON, _day(SHEET_ROUND), 8.0)
    assert states.set_index("player_id").loc["N", ["missed", "season_games"]].tolist() == [0, 1]
    ahead = pd.DataFrame({"team": "A", "game_key": list("wxyz"), "h": [1, 2, 3, 4]})
    after = chances_for(_model(world), with_shares(states, new), ahead)
    np.testing.assert_allclose(_of(out, "N"), _of(after, "N"), rtol=1e-12)
    # Left off it he is pulled, as now, and a maybe is between the two.
    off = NewPlayers(new.rows, Settings(k_share=2.0))
    left_out, maybe = _run(with_n, _sheet(), new_players=new), _run(with_n, _sheet({**REGULARS, "N": 0.5}),
                                                                    new_players=new)
    np.testing.assert_array_equal(_of(left_out, "N"), _of(_run(with_n, _sheet(), new_players=off), "N"))
    np.testing.assert_allclose(_of(maybe, "N"), (_of(out, "N") + _of(left_out, "N")) / 2)
