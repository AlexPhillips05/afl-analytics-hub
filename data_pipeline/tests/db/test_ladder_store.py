from datetime import date, datetime, timedelta, timezone

import pandas as pd
import pytest

from db.fantasy_projections import replace_backtest_projections as replace_fantasy_backtest
from db.fixtures import link_matches
from db.ladder import latest_fixture_season, mean_total, read_fantasy_backtest_rows, read_ladder_inputs, \
    read_season_tips, replace_backtest_finals, replace_finals, \
    replace_backtest_projections, replace_projections
from db.matches import replace_matches
from db.predictions import upsert_live
from elo.models import MatchResult
from fantasy_projection.season import SEASON_ROW_COLUMNS
from ladder.finals import FinalsChance
from ladder.finals_state import Tip
from ladder.run import project_season
from ladder.simulate import Projection, Remaining
from ladder.standings import Game
from predictions.build import LIVE, Prediction
from tests.db.helpers import fixture_game, load_fixtures, played_match, rows

NOW = datetime(2027, 3, 20, tzinfo=timezone.utc)


def _pred(fid, prob=0.6, margin=8.0, tip="Sydney"):
    return Prediction(fixture_id=fid, source=LIVE, model_version="v1", home_elo=1550.0, away_elo=1500.0,
                      home_vai=20.0, away_vai=0.0, tip_team=tip, home_win_prob=prob, pred_home_margin=margin)


def _setup(db_conn):
    """2026: one played game (for the mean total). 2027: one played, one predicted, a final (ignored)."""
    played26 = datetime(2026, 3, 19, 8, 30, tzinfo=timezone.utc)
    played27 = datetime(2027, 3, 17, 8, 30, tzinfo=timezone.utc)
    games = [fixture_game("F26", played26), fixture_game("F27a", played27),
             fixture_game("F27b", NOW + timedelta(days=2), home="West Coast", away="Footscray", venue="Perth Stadium"),
             fixture_game("F27GF", NOW + timedelta(days=200), is_final=True, round_name="Grand Final")]
    team_ids, venue_ids = load_fixtures(db_conn, games)
    replace_matches(db_conn, [played_match(1, date(2026, 3, 19)), played_match(2, date(2027, 3, 17))],
                    team_ids, venue_ids)
    link_matches(db_conn)
    upsert_live(db_conn, [_pred("F27b", prob=0.55, margin=3.0, tip="West Coast")], team_ids, NOW)
    return team_ids


def test_reads_played_and_remaining_home_and_away_games(db_conn):
    _setup(db_conn)

    inputs = read_ladder_inputs(db_conn, 2027)

    assert inputs.played == [Game("Sydney", "Geelong", 80, 71)]       # played_match: 12.8 v 10.11
    assert inputs.remaining == [Remaining("West Coast", "Footscray", 0.55, 3.0)]
    assert inputs.teams == ["Footscray", "Geelong", "Sydney", "West Coast"]
    assert inputs.as_of == date(2027, 3, 17)
    assert latest_fixture_season(db_conn) == 2027
    assert mean_total(db_conn, 2027) == 151.0


def test_an_unpredicted_fixture_is_an_error(db_conn):
    _setup(db_conn)
    load_fixtures(db_conn, [fixture_game("F27c", NOW + timedelta(days=9), home="Geelong", away="Sydney")])

    with pytest.raises(ValueError, match="F27c"):
        read_ladder_inputs(db_conn, 2027)


def test_projections_replace_the_seasons_rows(db_conn):
    team_ids = _setup(db_conn)
    first = [Projection("Sydney", 15.0, 60.0, 110.0, 0.9, 0.5, 0.2, (0.2, 0.8))]
    second = [Projection("Geelong", 12.0, 48.0, 101.5, 0.6, 0.3, 0.1, (0.1, 0.9))]

    replace_projections(db_conn, 2027, first, team_ids, date(2027, 3, 17), 10_000, NOW, after_round=1)
    assert replace_projections(db_conn, 2027, second, team_ids, date(2027, 3, 17), 10_000, NOW, after_round=1) == 1

    assert rows(db_conn, "SELECT t.name, p.season, p.p_finals, p.positions, p.simulations FROM ladder_projections p "
                         "JOIN teams t ON t.id = p.team_id") == [("Geelong", 2027, 0.6, [0.1, 0.9], 10_000)]


def test_inputs_carry_the_latest_round_with_a_result(db_conn):
    _setup(db_conn)
    assert read_ladder_inputs(db_conn, 2027).after_round == 1          # played_match is round 1


def test_a_re_run_replaces_only_its_round(db_conn):
    team_ids = _setup(db_conn)
    pre = [Projection("Sydney", 15.0, 60.0, 110.0, 0.9, 0.5, 0.2, (0.2, 0.8))]
    r1 = [Projection("Sydney", 14.0, 56.0, 108.0, 0.8, 0.4, 0.1, (0.1, 0.9))]
    replace_projections(db_conn, 2027, pre, team_ids, None, 10_000, NOW, after_round=-1)
    replace_projections(db_conn, 2027, r1, team_ids, date(2027, 3, 17), 10_000, NOW, after_round=1)
    replace_projections(db_conn, 2027, r1, team_ids, date(2027, 3, 17), 10_000, NOW, after_round=1)

    assert rows(db_conn, "SELECT after_round, source, p_finals FROM ladder_projections ORDER BY after_round") == [
        (-1, "live", 0.9), (1, "live", 0.8)]


def test_backtest_rows_replace_all_backtest_rows_and_leave_live(db_conn):
    team_ids = _setup(db_conn)
    p = [Projection("Sydney", 14.0, 56.0, 108.0, 0.8, 0.4, 0.1, (0.1, 0.9))]
    replace_projections(db_conn, 2027, p, team_ids, None, 10_000, NOW, after_round=-1)
    replace_backtest_projections(db_conn, [(2026, -1, None, p), (2026, 1, date(2026, 3, 19), p)], team_ids, 10_000, NOW)
    replace_backtest_projections(db_conn, [(2026, 1, date(2026, 3, 19), p)], team_ids, 10_000, NOW)

    assert rows(db_conn, "SELECT season, after_round, source, as_of FROM ladder_projections ORDER BY source, season") == [
        (2026, 1, "backtest", date(2026, 3, 19)), (2027, -1, "live", None)]


def test_replace_backtest_projections_refuses_no_runs(db_conn):
    team_ids = _setup(db_conn)
    p = [Projection("Sydney", 14.0, 56.0, 108.0, 0.8, 0.4, 0.1, (0.1, 0.9))]
    replace_backtest_projections(db_conn, [(2026, 1, date(2026, 3, 19), p)], team_ids, 10_000, NOW)

    with pytest.raises(ValueError, match="no backtest runs to write"):
        replace_backtest_projections(db_conn, [], team_ids, 10_000, NOW)
    assert rows(db_conn, "SELECT count(*) FROM ladder_projections WHERE source = 'backtest'") == [(1,)]


def test_reads_fantasy_backtest_rows_for_the_seasons_asked(db_conn):
    team_ids = _setup(db_conn)
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('a', 'Errol', 'Gulden')")
    base = {"player_id": "a", "team": "Sydney", "games_so_far": 0, "avg_so_far": None,
            "expected_games_remaining": 20.5, "expected_rest_avg": 95.0, "expected_season_avg": 95.0,
            "expected_season_total": 1947.5, "season_avg_p10": 80.0, "season_avg_p90": 108.0,
            "season_total_p10": 1500.0, "season_total_p90": 2300.0, "chance_next": 0.9, "remaining_rounds": 24, "p_avg_100": None}
    frame = pd.DataFrame([base, {**base, "expected_games_remaining": 7.0}])
    frame = frame.assign(season=[2025, 2026], after_round=[-1, 3])[["season", "after_round", *SEASON_ROW_COLUMNS]]
    replace_fantasy_backtest(db_conn, frame, team_ids, 2000, "bt")
    got = read_fantasy_backtest_rows(db_conn, [2026])
    assert got.to_dict("records") == [{"season": 2026, "after_round": 3, "team": "Sydney", "player_id": "a",
                                       "expected_games_remaining": 7.0}]


def test_finals_chances_replace_their_point_and_source(db_conn):
    team_ids = _setup(db_conn)
    a = [FinalsChance("Sydney", 0.9, 0.5, 0.8, 0.7, 0.5, 0.3, 0.2)]
    b = [FinalsChance("Geelong", 0.8, 0.4, 0.7, 0.6, 0.4, 0.2, 0.1)]
    replace_finals(db_conn, 2027, a, team_ids, None, 10_000, NOW, after_round=-1)
    replace_finals(db_conn, 2027, a, team_ids, date(2027, 3, 17), 10_000, NOW, after_round=1)
    replace_finals(db_conn, 2027, b, team_ids, date(2027, 3, 17), 10_000, NOW, after_round=1)
    replace_backtest_finals(db_conn, [(2026, 1, None, a), (2026, 2, None, a)], team_ids, 10_000, NOW)
    replace_backtest_finals(db_conn, [(2026, 2, None, b)], team_ids, 10_000, NOW)

    assert rows(db_conn, "SELECT season, after_round, source, t.name, p_last8, p_premier FROM finals_projections "
                         "JOIN teams t ON t.id = team_id ORDER BY 1, 2") == [
        (2026, 2, "backtest", "Geelong", 0.7, 0.1), (2027, -1, "live", "Sydney", 0.8, 0.2),
        (2027, 1, "live", "Geelong", 0.7, 0.1)]
    with pytest.raises(ValueError, match="no backtest runs to write"):
        replace_backtest_finals(db_conn, [], team_ids, 10_000, NOW)


def test_reads_a_seasons_tips(db_conn):
    _setup(db_conn)
    assert read_season_tips(db_conn, 2027, LIVE) == [Tip(1, "West Coast", "Footscray", 0.55, 0.0, 0.0, False)]


CLUBS = ["Adelaide", "Brisbane Lions", "Carlton", "Collingwood", "Essendon", "Fremantle", "Geelong", "Gold Coast",
         "Hawthorn", "Melbourne"]


def _ten_club_season(db_conn, wildcards: int):
    """2027 with ten clubs: one round played (each home club won, by less down the list, so 1st-5th are the home
    clubs in name order), then `wildcards` Wildcard games and a tipped semi-final."""
    def final(mid, home, away, day, code):
        return MatchResult(2027, 2, True, home, away, 14, 0, 10, 0, f"afltables-{mid}", day, "M.C.G.", code)

    home_away = [MatchResult(2027, 1, False, CLUBS[i], CLUBS[9 - i], 20 - i, 0, 10, 0, f"afltables-{i + 1}",
                             date(2027, 3, 17), "M.C.G.", "R1") for i in range(5)]
    # Ladder: Adelaide, Brisbane, Carlton, Collingwood, Essendon, Fremantle (lost by 6 goals), Geelong, Gold Coast, ...
    games = [final(11, "Geelong", "Melbourne", date(2027, 8, 27), "WF"),
             final(12, "Gold Coast", "Hawthorn", date(2027, 8, 28), "WF")][:wildcards]
    earlier = [played_match(99, date(2026, 3, 19))]
    start = datetime(2027, 9, 3, 8, 30, tzinfo=timezone.utc)
    team_ids, venue_ids = load_fixtures(db_conn, [
        fixture_game(f"R{i}", datetime(2027, 3, 17, 8, 30, tzinfo=timezone.utc), home=CLUBS[i], away=CLUBS[9 - i],
                     venue="M.C.G.") for i in range(5)] + [
        fixture_game("QF1", start, home="Adelaide", away="Collingwood", venue="Adelaide Oval", round_number=3,
                     round_name="Qualifying & Elimination Finals", is_final=True)])
    replace_matches(db_conn, earlier + home_away + games, team_ids, venue_ids)
    link_matches(db_conn)
    upsert_live(db_conn, [_pred("QF1", prob=0.999999, tip="Adelaide")], team_ids, NOW)
    return team_ids


@pytest.mark.parametrize("wildcards, after_round", [(0, 1), (1, 2), (2, 2)])
def test_a_projection_carries_on_through_the_finals(db_conn, wildcards, after_round):
    team_ids = _ten_club_season(db_conn, wildcards)

    run = project_season(db_conn, team_ids, NOW)

    assert run.remaining == 0
    got = rows(db_conn, "SELECT t.name, f.after_round, f.as_of, p_last8, p_prelim, p_premier FROM finals_projections f "
                        "JOIN teams t ON t.id = team_id")
    assert {r[1] for r in got} == {after_round} and sum(r[5] for r in got) == pytest.approx(1)
    last8 = {name: chance for name, _, _, chance, *_ in got}
    assert (last8["Geelong"] == 1.0) is (wildcards >= 1) and (last8["Gold Coast"] == 1.0) is (wildcards == 2)
    prelim = {name: chance for name, *_, chance, _ in got}
    assert prelim["Adelaide"] > 0.95         # its stored tip: a near certainty, whatever its rating
    assert rows(db_conn, "SELECT DISTINCT after_round FROM ladder_projections") == [(1,)]
