from datetime import date, datetime, timezone

import pandas as pd
import pytest

from brownlow import load
from brownlow.load import PLAYER_STATS, attach_brownlow, attach_coaches, build_player_matches, link_games
from elo.models import MatchResult


def _match(game, day, home="Sydney", away="Carlton", round_number=1, is_final=False):
    return MatchResult(season=day.year, round_number=round_number, is_final=is_final, home_team=home, away_team=away,
                       home_goals=12, home_behinds=8, away_goals=10, away_behinds=11, match_id=f"afltables-{game}",
                       date=day, venue="S.C.G.", round_code="R1")


D1, D2, D3 = date(2024, 3, 7), date(2024, 3, 15), date(2024, 9, 6)
MATCHES = [
    _match(1, D1, round_number=0),
    _match(2, D2, home="Carlton", away="Sydney", round_number=1),
    _match(3, D3, round_number=26, is_final=True),
]
# AFL API names; four players a side is enough for the rules.
SQUADS = {
    "Sydney Swans": [("s1", "Isaac", "Heeney"), ("s2", "Errol", "Gulden"), ("s3", "Callum", "Mills"),
                     ("s4", "Tom", "McCartin")],
    "Carlton": [("c1", "Patrick", "Cripps"), ("c2", "Sam", "Walsh"), ("c3", "Charlie", "Curnow"),
                ("c4", "Jacob", "Weitering")],
    "Geelong Cats": [("g1", "Max", "Holmes")],
}
GAMES = [("CD_1", D1, "Sydney Swans", "Carlton"), ("CD_2", D2, "Carlton", "Sydney Swans"),
         ("CD_3", D3, "Sydney Swans", "Carlton")]


def _api(games=GAMES, squads=SQUADS):
    rows = []
    for provider_id, day, home, away in games:
        for team in (home, away):
            for pid, given, surname in squads[team]:
                row = dict(provider_id=provider_id, season=day.year,
                           utc_start_time=datetime(day.year, day.month, day.day, 8, 30, tzinfo=timezone.utc),
                           home_team=home, away_team=away, team=team, player_id=pid, given_name=given,
                           surname=surname, position="C", captain=False, time_on_ground=80)
                row.update({s: 1 for s in PLAYER_STATS})
                rows.append(row)
    return pd.DataFrame(rows)


def _tables(votes):
    """AFL Tables rows for every player; votes = {(game_date, surname): n}. AFL Tables writes 'Lachlan'-style names."""
    rows = []
    for _, day, home, away in GAMES:
        h, a = ("Sydney", "Carlton") if home == "Sydney Swans" else ("Carlton", "Sydney")
        for team_api, team in (("Sydney Swans", "Sydney"), ("Carlton", "Carlton")):
            for _, given, surname in SQUADS[team_api]:
                rows.append(dict(date=day, home_team=h, away_team=a, playing_for=team, first_name=given,
                                 surname=surname, brownlow_votes=votes.get((day, surname), 0 if day != D3 else None)))
    return pd.DataFrame(rows)


GOOD_VOTES = {(D1, "Heeney"): 3, (D1, "Cripps"): 2, (D1, "Gulden"): 1,
              (D2, "Walsh"): 3, (D2, "Mills"): 2, (D2, "Curnow"): 1}


def _coaches(season=2024, round_index=1, home="Sydney Swans", away="Carlton", votes=None):
    votes = votes or {"Isaac Heeney (SYD)": 10, "Patrick Cripps (CARL)": 8, "Errol Gulden (SYD)": 6,
                      "Sam Walsh (CARL)": 4, "Tom McCartin (SYD)": 2}
    return pd.DataFrame([dict(season=season, round_index=round_index, home_team=home, away_team=away,
                              player_name=name, coaches_votes=float(v)) for name, v in votes.items()])


def test_games_link_by_teams_and_date_and_later_games_wait():
    later = ("CD_9", date(2024, 9, 20), "Sydney Swans", "Carlton")
    rows, problems, warnings = link_games(_api(GAMES + [later]), MATCHES)
    assert problems == []
    assert sorted(rows["match_id"].unique()) == ["afltables-1", "afltables-2", "afltables-3"]
    assert set(rows["team"]) == {"Sydney", "Carlton"}
    assert len(warnings) == 1 and "CD_9" in warnings[0]


def test_a_game_with_no_match_before_the_latest_date_is_a_problem():
    stray = ("CD_8", date(2024, 4, 1), "Sydney Swans", "Carlton")
    _, problems, _ = link_games(_api(GAMES + [stray]), MATCHES)
    assert len(problems) == 1 and "CD_8" in problems[0]


def test_brownlow_votes_link_and_finals_stay_null():
    players, _, _ = link_games(_api(), MATCHES)
    out, problems, counted = attach_brownlow(players, _tables(GOOD_VOTES), MATCHES)
    assert problems == [] and counted == {2024}
    by = out.set_index(["match_id", "player_id"])["brownlow_votes"]
    assert by[("afltables-1", "s1")] == 3 and by[("afltables-1", "c1")] == 2 and by[("afltables-1", "s3")] == 0
    assert out.loc[out["match_id"] == "afltables-3", "brownlow_votes"].isna().all()


def test_a_game_with_two_three_votes_is_a_problem():
    players, _, _ = link_games(_api(), MATCHES)
    bad = {**GOOD_VOTES, (D1, "Cripps"): 3}
    _, problems, _ = attach_brownlow(players, _tables(bad), MATCHES)
    assert any("afltables-1" in p and "[1, 3, 3]" in p for p in problems)


def test_an_unlinkable_vote_getter_is_named():
    players, _, _ = link_games(_api(), MATCHES)
    tables = _tables(GOOD_VOTES)
    tables.loc[tables["surname"] == "Heeney", "first_name"] = "Zed"
    tables.loc[tables["surname"] == "Heeney", "surname"] = "Unknown"
    _, problems, _ = attach_brownlow(players, tables, MATCHES)
    assert any("Zed Unknown" in p for p in problems)


def test_a_season_before_the_count_has_null_votes():
    players, _, _ = link_games(_api(), MATCHES)
    tables = _tables({})
    tables["brownlow_votes"] = None
    out, problems, counted = attach_brownlow(players, tables, MATCHES)
    assert problems == [] and counted == set() and out["brownlow_votes"].isna().all()


def test_coaches_votes_link_by_round_index_and_others_get_zero_or_null():
    players, _, _ = link_games(_api(), MATCHES)
    out, problems, warnings = attach_coaches(players, _coaches(), MATCHES)
    assert problems == [] and warnings == []
    by = out.set_index(["match_id", "player_id"])["coaches_votes"]
    assert by[("afltables-1", "s1")] == 10 and by[("afltables-1", "c3")] == 0
    assert out.loc[out["match_id"] != "afltables-1", "coaches_votes"].isna().all()   # round 2 not in; finals never


def test_coaches_votes_not_totalling_thirty_are_a_problem():
    players, _, _ = link_games(_api(), MATCHES)
    _, problems, _ = attach_coaches(players, _coaches(votes={"Isaac Heeney (SYD)": 10}), MATCHES)
    assert any("total 10" in p for p in problems)


def test_a_coaches_round_that_does_not_match_is_skipped_with_a_warning():
    players, _, _ = link_games(_api(), MATCHES)
    stale = _coaches(round_index=2, home="Geelong Cats", away="Carlton")    # no such game near round 1
    out, problems, warnings = attach_coaches(players, stale, MATCHES)
    assert problems == [] and len(warnings) == 1 and out["coaches_votes"].isna().all()


def test_build_raises_listing_every_problem_and_known_gaps_are_skipped(monkeypatch):
    bad = {**GOOD_VOTES, (D2, "Mills"): 3}
    with pytest.raises(ValueError, match="afltables-2"):
        build_player_matches(_api(), _tables(bad), _coaches(), MATCHES)
    monkeypatch.setitem(load.KNOWN_GAPS, "afltables-2", "test")
    result = build_player_matches(_api(), _tables(bad), _coaches(), MATCHES)
    assert result.player_matches.loc[result.player_matches["match_id"] == "afltables-2", "brownlow_votes"].isna().all()


def test_a_final_links_when_the_sources_disagree_on_the_home_team():
    swapped = [("CD_3", D3, "Carlton", "Sydney Swans")]          # AFL Tables: Sydney v Carlton
    rows, problems, _ = link_games(_api(swapped), MATCHES)
    assert problems == [] and set(rows["match_id"]) == {"afltables-3"}


def test_coaches_votes_use_the_club_code_when_both_teams_have_the_same_name():
    squads = {"Sydney Swans": [("s1", "Josh P.", "Kennedy"), ("s2", "Errol", "Gulden"), ("s3", "Isaac", "Heeney")],
              "Carlton": [("c1", "Josh J.", "Kennedy"), ("c2", "Sam", "Walsh"), ("c3", "Patrick", "Cripps")]}
    players, _, _ = link_games(_api(GAMES[:1], squads), MATCHES)
    votes = {"Josh Kennedy (SYD)": 10, "Josh Kennedy (CARL)": 8, "Errol Gulden (SYD)": 6, "Sam Walsh (CARL)": 4,
             "Isaac Heeney (SYD)": 2}
    out, problems, _ = attach_coaches(players, _coaches(votes=votes), MATCHES)
    by = out.set_index("player_id")["coaches_votes"]
    assert problems == [] and by["s1"] == 10 and by["c1"] == 8


def test_a_confirmed_coaches_misnaming_is_corrected(monkeypatch):
    monkeypatch.setitem(load.COACHES_CORRECTIONS, (2024, 1, "Wrong Name (SYD)"), "Isaac Heeney (SYD)")
    players, _, _ = link_games(_api(), MATCHES)
    votes = {"Wrong Name (SYD)": 10, "Patrick Cripps (CARL)": 8, "Errol Gulden (SYD)": 6, "Sam Walsh (CARL)": 4,
             "Tom McCartin (SYD)": 2}
    out, problems, _ = attach_coaches(players, _coaches(votes=votes), MATCHES)
    assert problems == [] and out.set_index(["match_id", "player_id"])["coaches_votes"][("afltables-1", "s1")] == 10


def test_coaches_games_link_either_way_round_and_by_the_dates_of_their_round():
    # AFL Tables files a postponed Opening Round game under round 0, though it was played in round 1's week; the
    # coaches list it in round 1, the other way round.
    matches = [_match(1, D1, round_number=0), _match(5, D2, home="Geelong", away="Carlton", round_number=1),
               _match(4, date(2024, 3, 16), round_number=0)]
    games = [("CD_1", D1, "Sydney Swans", "Carlton"), ("CD_5", D2, "Geelong Cats", "Carlton"),
             ("CD_4", date(2024, 3, 16), "Sydney Swans", "Carlton")]
    players, problems, _ = link_games(_api(games), matches)
    assert problems == []
    late = _coaches(round_index=2, home="Carlton", away="Sydney Swans")   # round index 2 = round 1 (15 March)
    out, problems, warnings = attach_coaches(players, late, matches)
    assert problems == [] and warnings == []
    assert set(out.loc[out["coaches_votes"].notna(), "match_id"]) == {"afltables-4"}


def test_a_confirmed_coaches_team_typo_is_corrected(monkeypatch):
    monkeypatch.setitem(load.COACHES_GAME_CORRECTIONS, (2024, 1, "Carlton", "Carlton"), ("Sydney Swans", "Carlton"))
    players, _, _ = link_games(_api(), MATCHES)
    out, problems, warnings = attach_coaches(players, _coaches(home="Carlton", away="Carlton"), MATCHES)
    assert problems == [] and warnings == [] and out["coaches_votes"].notna().any()


def _two_round_season(extra_games=()):
    """Round 1 Sydney v Carlton (7 days before the round 2 game, so inside its window) and round 2 Geelong v Carlton."""
    d1, d2 = date(2024, 3, 14), date(2024, 3, 21)
    matches = [_match(1, d1, round_number=1),
               _match(2, d2, home="Geelong", away="Collingwood", round_number=2), *extra_games]
    return matches, _api(games=[("CD_1", d1, "Sydney Swans", "Carlton")])


def test_a_stale_coaches_round_repeating_the_previous_one_is_dropped_with_a_warning():
    matches, api = _two_round_season()
    players, _, _ = link_games(api, matches)
    coaches = pd.concat([_coaches(round_index=1), _coaches(round_index=2)], ignore_index=True)
    out, problems, warnings = attach_coaches(players, coaches, matches)
    assert problems == []
    assert len(warnings) == 1 and "round 2" in warnings[0] and "stale" in warnings[0]
    assert out["coaches_votes"].sum() == 30


def test_a_dropped_coaches_round_is_a_problem_before_the_latest_season_and_a_warning_in_it():
    players, _, _ = link_games(_api(), MATCHES)
    earlier = [_match(9, date(2023, 3, 16), round_number=1), *MATCHES]
    stale = _coaches(season=2023, round_index=2)               # 2023 has one round: no such round
    _, problems, warnings = attach_coaches(players, pd.concat([_coaches(), stale]), earlier)
    assert len(problems) == 1 and "2023 round 2" in problems[0] and warnings == []
    _, problems, warnings = attach_coaches(players, _coaches(round_index=5), MATCHES)   # latest season
    assert problems == [] and len(warnings) == 1


def test_two_coaches_names_resolving_to_one_player_is_a_problem():
    players, _, _ = link_games(_api(), MATCHES)
    votes = {"Isaac Heeney (SYD)": 10, "I Heeney (SYD)": 8, "Errol Gulden (SYD)": 6, "Sam Walsh (CARL)": 4,
             "Tom McCartin (SYD)": 2}
    _, problems, _ = attach_coaches(players, _coaches(votes=votes), MATCHES)
    assert len(problems) == 1 and "total 20 after linking" in problems[0]


def test_a_season_with_matches_but_no_api_rows_is_a_problem():
    later = _match(8, date(2025, 3, 20), round_number=1)
    with pytest.raises(ValueError, match="No AFL API player stats for 2025"):
        build_player_matches(_api(), _tables(GOOD_VOTES), _coaches(), [*MATCHES, later])
