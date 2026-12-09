import math

import pytest

from ladder.standings import Game, finals_spots, standings


def test_wins_draws_points_and_percentage():
    table = standings([Game("Sydney", "Geelong", 80, 70), Game("Geelong", "Sydney", 70, 70)], ["Geelong", "Sydney"])

    sydney, geelong = table
    assert (sydney.team, sydney.played, sydney.wins, sydney.losses, sydney.draws) == ("Sydney", 2, 1, 0, 1)
    assert (sydney.points, sydney.points_for, sydney.points_against) == (6, 150, 140)
    assert sydney.percentage == pytest.approx(150 / 140 * 100)
    assert (geelong.points, geelong.losses, geelong.draws) == (2, 1, 1)


def test_order_is_points_then_percentage_then_points_for_then_name():
    games = [
        Game("A", "B", 100, 50),   # A: 4 pts, 200%
        Game("C", "D", 60, 30),    # C: 4 pts, 200%, fewer points for than A
        Game("E", "F", 90, 80),    # E: 4 pts, 112.5%
    ]
    order = [s.team for s in standings(games, ["A", "B", "C", "D", "E", "F", "G"])]

    assert order[:3] == ["A", "C", "E"]
    assert order[3:] == ["F", "B", "D", "G"]   # F 88.9%, B 50%, D 50% (B scored more), G no games (0%)


def test_clubs_with_identical_records_are_in_name_order():
    games = [Game("D", "B", 60, 30), Game("C", "A", 60, 30)]   # D and C: 4 pts, 200%, 60 for; B and A: 0 pts, 50%
    order = [s.team for s in standings(games, ["A", "B", "C", "D"])]

    assert order == ["C", "D", "A", "B"]


def test_clubs_with_no_games_are_listed_level_on_zero():
    table = standings([], ["West Coast", "Adelaide"])

    assert [(s.team, s.played, s.points, s.percentage) for s in table] == [("Adelaide", 0, 0, 0.0),
                                                                           ("West Coast", 0, 0, 0.0)]


def test_unbeaten_without_conceding_is_infinite_percentage():
    assert math.isinf(standings([Game("A", "B", 50, 0)], ["A", "B"])[0].percentage)


def test_finals_spots_ten_from_2026():
    assert (finals_spots(2025), finals_spots(2026), finals_spots(2027)) == (8, 10, 10)


def test_a_game_with_an_unknown_club_is_an_error():
    with pytest.raises(KeyError):
        standings([Game("A", "Z", 50, 40)], ["A", "B"])
