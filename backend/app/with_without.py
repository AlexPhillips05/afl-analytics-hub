"""With / without (spec 2026-12-28-fantasy-with-without): how players scored in the games a teammate missed, against the
games they played together. Describes past games; no projection uses it. Pure.

`likely` is the part of the points difference that is usually down to the absence. A teammate who has simply improved
shows a difference too, so the shrink was fitted on 2022-2026 against the games the missing player did play: the
difference x n / (n + K), n = games without, K by look-back."""
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date

from app.dvp import MIN_TOG
from app.role_reasons import MIN_WITH, MIN_WITHOUT
from app.roles import CBA_ATTENDERS, FIRST_SEASON, round_label

VIEWS = ("benefits", "player")
LOOK_BACKS: dict[str, tuple[int | None, int]] = {"1": (1, 100), "2": (2, 50), "3": (3, 70), "all": (None, 100)}  # seasons, K
DEFAULT_BACK = "2"
MAX_LISTED = 20              # the latest games without him listed under a row
SHARES = {"cba_share": "cba", "kick_in_share": "kick_ins", "ruck_share": "ruck"}


@dataclass(frozen=True)
class Appearance:
    """One home-and-away game a player was on the ground for at least MIN_TOG% of, for the player list."""
    player_id: str
    name: str
    team: str
    match_id: str
    date: date
    fantasy: int | None


@dataclass(frozen=True)
class ClubRow:
    """A player_matches row of one club's home-and-away games."""
    player_id: str
    name: str
    match_id: str
    season: int
    round: int
    date: date
    opponent: str
    time_on_ground: float | None
    fantasy: int | None
    cba: int | None
    kick_ins: int | None
    ruck: int | None


def first_season(latest: int, back: str) -> int:
    seasons = LOOK_BACKS[back][0]
    return FIRST_SEASON if seasons is None else max(FIRST_SEASON, latest - seasons + 1)


def _mean(values: Iterable[float | None]) -> float | None:
    kept = [v for v in values if v is not None]
    return sum(kept) / len(kept) if kept else None


def _departure(player_id: str, club: str, listed: dict[str, str]) -> dict:
    """Whether he is off the club's list, and the club whose list he is on instead (None: no club's)."""
    left = bool(listed) and listed.get(player_id) != club
    return {"left": left, "now": listed.get(player_id) if left else None}


def list_players(rows: list[Appearance], listed: dict[str, str]) -> list[dict]:
    """Everyone who has played, at the club he last played for: his games and average for it, and how many of its games
    he has missed since his first. `listed`: each player's club now (empty: not known, so nobody has left)."""
    latest: dict[str, Appearance] = {}
    club_dates: dict[str, dict[str, date]] = defaultdict(dict)
    for x in rows:
        club_dates[x.team][x.match_id] = x.date
        if x.player_id not in latest or x.date > latest[x.player_id].date:
            latest[x.player_id] = x
    own: dict[str, list[Appearance]] = defaultdict(list)
    for x in rows:
        if x.team == latest[x.player_id].team:
            own[x.player_id].append(x)
    players = []
    for pid, games in own.items():
        club, first = games[0].team, min(x.date for x in games)
        since = sum(d >= first for d in club_dates[club].values())
        players.append({"player_id": pid, "name": games[0].name, "team": club, "games": len(games),
                        "missed": since - len(games), "avg": _mean(x.fantasy for x in games),
                        **_departure(pid, club, listed)})
    return sorted(players, key=lambda p: (p["name"], p["player_id"]))


class ClubGames:
    """One club's games: who was on the ground for at least MIN_TOG% of each, and the club's totals."""

    def __init__(self, rows: list[ClubRow]):
        self.played: dict[str, dict[str, ClubRow]] = defaultdict(dict)      # player -> match -> row
        self.names: dict[str, str] = {}
        self.dates: dict[str, date] = {}
        self.totals: dict[tuple[str, str], int] = defaultdict(int)          # (match, column) -> the club's total
        for x in rows:
            self.dates[x.match_id] = x.date
            for column in SHARES.values():
                self.totals[x.match_id, column] += getattr(x, column) or 0
            if (x.time_on_ground or 0) >= MIN_TOG:
                self.played[x.player_id][x.match_id] = x
                self.names[x.player_id] = x.name

    def share(self, x: ClubRow, column: str) -> float | None:
        value, total = getattr(x, column), self.totals[x.match_id, column]
        if value is None or not total:
            return None
        return value * (CBA_ATTENDERS if column == "cba" else 1) / total

    def figures(self, games: list[ClubRow]) -> dict:
        return {"games": len(games), "avg": _mean(x.fantasy for x in games),
                **{name: _mean(self.share(x, column) for x in games) for name, column in SHARES.items()}}

    def missed_by(self, player_id: str) -> int | None:
        """The club's games since his first that he missed; None if he played none of them."""
        his = self.played.get(player_id)
        if not his:
            return None
        first = min(x.date for x in his.values())
        return sum(d >= first for d in self.dates.values()) - len(his)

    def pair(self, missing: str, player_id: str, k: int) -> dict | None:
        """`player_id`'s games with and without `missing`, from the missing player's first game for the club; None
        without enough of either."""
        his, mine = self.played.get(missing, {}), self.played.get(player_id, {})
        if not his or not mine:
            return None
        first = min(x.date for x in his.values())
        together = [x for m, x in mine.items() if m in his]
        without = sorted((x for m, x in mine.items() if m not in his and x.date >= first), key=lambda x: x.date, reverse=True)
        if len(together) < MIN_WITH or len(without) < MIN_WITHOUT:
            return None
        both, alone = self.figures(together), self.figures(without)
        if both["avg"] is None or alone["avg"] is None:
            return None
        diff = alone["avg"] - both["avg"]
        return {"together": both, "without": alone, "diff": diff, "likely": diff * len(without) / (len(without) + k),
                "without_games": [{"season": x.season, "round": round_label(x.round), "opponent": x.opponent,
                                   "fantasy": x.fantasy, **{n: self.share(x, c) for n, c in SHARES.items()}}
                                  for x in without[:MAX_LISTED]]}


def compare(games: ClubGames, view: str, player_id: str, back: str, team: str, listed: dict[str, str],
            recent: set[str]) -> list[dict]:
    """One row per teammate, likeliest gain first. benefits: the teammate with and without the player (teammates who have
    left can't benefit). player: the player with and without the teammate, for teammates in `recent` (they played for the
    club this season or last), those who have left tagged."""
    k, rows = LOOK_BACKS[back][1], []
    for mate, name in games.names.items():
        departure = _departure(mate, team, listed)
        if mate == player_id or (departure["left"] if view == "benefits" else mate not in recent):
            continue
        found = games.pair(player_id, mate, k) if view == "benefits" else games.pair(mate, player_id, k)
        if found:
            rows.append({"player_id": mate, "name": name, **departure, **found})
    return sorted(rows, key=lambda r: (-r["likely"], r["name"], r["player_id"]))
