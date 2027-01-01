from app.highlights import GAME_OF_ROUND, UPSET_WATCH, highlights


def game(fid, home, away, p=0.5, home_elo=1500, away_elo=1500, final=False, home_lineup=None, away_lineup=None):
    return {"fixture_id": fid, "home_team": home, "away_team": away, "home_win_prob": p, "home_elo": home_elo,
            "away_elo": away_elo, "home_lineup": home_lineup, "away_lineup": away_lineup, "is_final": final}


def filler(n):
    return [game(f"x{i}", f"H{i}", f"A{i}", p=0.9) for i in range(n)]


def test_game_of_the_round_is_close_and_strong():
    close_weak = game("weak", "A", "B", 0.5, 1420, 1430)
    close_strong = game("strong", "C", "D", 0.55, 1600, 1640)
    one_sided = game("rout", "E", "F", 0.85, 1700, 1500)
    marks = highlights([close_weak, close_strong, one_sided, *filler(2)], {}, 0)
    assert [fid for fid, m in marks.items() if GAME_OF_ROUND in m] == ["strong"]


def test_lineups_count_towards_strength():
    a = game("a", "A", "B", home_lineup=-60, away_lineup=-60)
    marks = highlights([a, game("b", "C", "D"), *filler(3)], {}, 0)
    assert marks["b"] == [GAME_OF_ROUND] and marks["a"] == []


def test_small_rounds_and_finals_have_no_game_of_the_round():
    assert not any(highlights(filler(4), {}, 9).values())
    finals = [game(f"f{i}", "A", "B", 0.5, final=True) for i in range(6)]
    assert not any(highlights(finals, {"A": 1, "B": 9}, 9).values())


def test_upset_watch_needs_a_lower_club_with_a_real_chance_and_a_settled_ladder():
    places = {"Top": 2, "Low": 7, "Mid": 6}
    games = [game("home", "Low", "Top", 0.40), game("away", "Top", "Low", 0.60), game("slim", "Low", "Top", 0.39),
             game("near", "Mid", "Top", 0.50), game("top", "Top", "Low", 0.70), game("new", "Unknown", "Top", 0.5)]
    marked = lambda rounds: [f for f, m in highlights(games, places, rounds).items() if UPSET_WATCH in m]  # noqa: E731
    assert marked(4) == ["home", "away"]
    assert marked(3) == []
