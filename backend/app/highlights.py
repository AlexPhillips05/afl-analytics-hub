"""Which of a round's games to mark on the tips page. Pure.

- Game of the round: one home-and-away game a round, the closest between strong clubs: (1 - 2|p - 0.5|) x (the clubs'
  average strength - 1400), strength = Elo + lineup adjustment.
- Upset watch: a club 5 or more ladder places below its opponent with a 40%+ chance, once four rounds have been played.
  Over 2022-2026 that is about one game a round, and those clubs won 57% (we gave them 51% on average).
"""
GAME_OF_ROUND, UPSET_WATCH = "game_of_round", "upset_watch"
MIN_GAMES = 5            # a round this size or bigger gets a game of the round
WEAK_CLUB = 1400         # strength that counts for nothing (an average club is 1500)
UPSET_ROUNDS = 4         # rounds (from Round 1) the ladder needs before an upset means anything
UPSET_PLACES = 5
UPSET_CHANCE = 0.4


def appeal(game: dict) -> float:
    strength = (game["home_elo"] + (game["home_lineup"] or 0) + game["away_elo"] + (game["away_lineup"] or 0)) / 2
    return (1 - 2 * abs(game["home_win_prob"] - 0.5)) * max(strength - WEAK_CLUB, 0)


def is_upset_watch(game: dict, places: dict[str, int]) -> bool:
    home, away = places.get(game["home_team"]), places.get(game["away_team"])
    if home is None or away is None or abs(home - away) < UPSET_PLACES:
        return False
    return (game["home_win_prob"] if home > away else 1 - game["home_win_prob"]) >= UPSET_CHANCE


def highlights(games: list[dict], places: dict[str, int], rounds_played: int) -> dict[str, list[str]]:
    """fixture_id -> marks for one round's games. `places`: the ladder before the round; `rounds_played`: rounds
    (numbered 1 or more) it holds."""
    marks: dict[str, list[str]] = {g["fixture_id"]: [] for g in games}
    if any(g["is_final"] for g in games):
        return marks
    if len(games) >= MIN_GAMES:
        marks[max(games, key=appeal)["fixture_id"]].append(GAME_OF_ROUND)
    if rounds_played >= UPSET_ROUNDS:
        for g in games:
            if is_upset_watch(g, places):
                marks[g["fixture_id"]].append(UPSET_WATCH)
    return marks
