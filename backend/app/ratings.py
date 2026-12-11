"""A season's rating history as chart data: the round slots and each club's line through them. Pure (main.py
supplies the rows from queries.rating_rows)."""
from datetime import date
from typing import NamedTuple


class RatingRow(NamedTuple):
    team: str
    opponent: str
    venue: str
    round_number: int
    round_code: str
    is_final: bool
    date: date
    score_for: int
    score_against: int
    rating_pre: float
    rating_post: float


# Finals weeks in order, by AFL Tables round code; the qualifying and elimination finals share week 1.
FINALS = {"WF": "WF", "QF": "F1", "EF": "F1", "SF": "SF", "PF": "PF", "GF": "GF"}
FINALS_ORDER = ["WF", "F1", "SF", "PF", "GF"]


def slot_of(row: RatingRow) -> tuple[str, str]:
    """(key, axis label) of a game's slot: R0 "OR", R7 "7", or a finals week."""
    if row.is_final:
        if row.round_code not in FINALS:
            raise ValueError(f"Unknown finals round {row.round_code!r}: add it to FINALS in app/ratings.py")
        week = FINALS[row.round_code]
        return week, week
    return f"R{row.round_number}", "OR" if row.round_number == 0 else str(row.round_number)


def _order(key: str) -> tuple[int, int]:
    if key == "start":
        return 0, 0
    if key.startswith("R"):
        return 1, int(key[1:])
    return 2, FINALS_ORDER.index(key)


def build_history(rows: list[RatingRow]) -> tuple[list[dict], list[dict]]:
    """(slots, teams) for one season. `rows`: one per club per game, in date order.

    A club's line starts at its first game's pre-game rating, then has a point after each game. A home-and-away slot
    with no game, before the club's last game, is a bye: the rating carries flat. Clubs are ordered by their latest
    rating, highest first.
    """
    if not rows:
        return [], []
    labels = {"start": "Start"}
    for row in rows:
        key, label = slot_of(row)
        labels[key] = label
    keys = sorted(labels, key=_order)
    slots = [{"key": k, "label": labels[k]} for k in keys]

    games_by_team: dict[str, list[RatingRow]] = {}
    for row in rows:
        games_by_team.setdefault(row.team, []).append(row)

    teams = []
    for name, games in games_by_team.items():
        # A later game in the same slot replaces an earlier one. Known case: the 2010 drawn Grand Final and its replay
        # are both GF; the later game's point is kept (the line is still right; the tooltip names the replay).
        played = {slot_of(g)[0]: g for g in games}
        last = max(keys.index(k) for k in played)
        rating = games[0].rating_pre
        points = [{"slot": "start", "rating": rating, "change": 0.0, "bye": False, "game": None}]
        for i, key in enumerate(keys[1:], start=1):
            game = played.get(key)
            if game is not None:
                points.append({"slot": key, "rating": game.rating_post, "change": game.rating_post - rating,
                               "bye": False, "game": {"opponent": game.opponent, "venue": game.venue,
                                                      "score_for": game.score_for, "score_against": game.score_against,
                                                      "date": game.date}})
                rating = game.rating_post
            elif key.startswith("R") and i < last:
                points.append({"slot": key, "rating": rating, "change": 0.0, "bye": True, "game": None})
        teams.append({"team": name, "rating": rating, "points": points})
    teams.sort(key=lambda t: (-t["rating"], t["team"]))
    return slots, teams
