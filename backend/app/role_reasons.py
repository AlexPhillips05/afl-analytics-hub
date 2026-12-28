"""Why a DPP watch player's role may have changed. Pure. Two kinds of reason:

`explain`: a teammate who used to do the job is missing, and the player does more of it without him.
Only jobs the stats measure: centre bounces (inside midfield), ruck contests and kick-ins (defence). A teammate named in
defence or attack being out says little: most clubs have one out every week, and players flagged at those roles moved
there about as often when an unrelated teammate went out (37% against 29%). It is a coincidence in time, not a proof, so
the page says "possible reason". data_pipeline/validate_role_reasons.py has the check.

`swap`: a teammate moved the other way over the same games. Only for moves to inside midfield and defence, where that
happens about twice as often at the player's club as at the others (forwards and rucks: no more than chance), and never
to or from outside midfield, the role stats and team sheets pin down least."""
from collections import Counter, defaultdict
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date, timedelta

from app.dvp import LINES, MIN_TOG, RUCK_SHARE
from app.out_of_position import FANTASY_POSITION, RoleRow, stats_role
from app.roles import CBA_ATTENDERS

JOBS = {"INS": "centre_bounces", "RUC": "ruck_contests", "DEF": "kick_ins"}
COLUMN = {"centre_bounces": "cba", "ruck_contests": "ruck", "kick_ins": "kick_ins"}
HOLDER_SHARE = {"centre_bounces": 0.35, "ruck_contests": 0.30, "kick_ins": 0.20}    # he did the job
MIN_GAIN = {"centre_bounces": 0.15, "ruck_contests": 0.12, "kick_ins": 0.10}        # and the player does this much more
PLAYER_GAMES = 20            # how far back the player's games with and without him go
HOLDER_GAMES = 5             # the teammate's share is over his last games before going out
MIN_WITH, MIN_WITHOUT = 3, 2
REGULAR = (3, 15)            # he played at least 3 of the club's last 15 games
MAX_NAMED = 3
SWAP_ROLES = ("INS", "DEF")
SWAP_NOW, SWAP_BEFORE = 5, 10    # the club's last 5 games against the 10 before them
SWAP_MIN_NOW, SWAP_MIN_BEFORE = 3, 4
REPORT_DAYS = 7              # an injury list up to a week after the club's last game describes that absence


@dataclass(frozen=True)
class Absence:
    """A teammate out of the side, and the player's share of one job in games with and since him."""
    player_id: str
    name: str
    since: date                  # his last full game
    held: float
    with_share: float
    without_share: float


class Games:
    """Who played each of a club's games up to a board, and each player's share of a job in them. A game under MIN_TOG%
    of the time on ground (hurt early) counts as missed."""

    def __init__(self, rows: list[RoleRow], season: int, after_round: int):
        self.totals: dict[tuple[str, str], dict[str, int]] = defaultdict(lambda: defaultdict(int))
        self.played: dict[tuple[str, str], dict[str, RoleRow]] = defaultdict(dict)       # (club, player) -> match -> row
        dates: dict[str, dict[str, date]] = defaultdict(dict)
        self.squad: dict[str, set[str]] = defaultdict(set)
        for x in rows:
            if x.season == season and x.round > after_round:
                continue
            dates[x.team][x.match_id] = x.date
            for job, column in COLUMN.items():
                self.totals[x.match_id, x.team][job] += getattr(x, column) or 0
            if (x.time_on_ground or 0) >= MIN_TOG:
                self.played[x.team, x.player_id][x.match_id] = x
                self.squad[x.team].add(x.player_id)
        self.order = {club: sorted(d, key=lambda m: (d[m], m)) for club, d in dates.items()}
        self.dates = dates
        self._moves: dict[tuple[str, str], tuple[str, str] | None] = {}

    def role(self, club: str, player_id: str, matches: list[str]) -> str:
        """The role he played in these games: what the stats say, unless the team sheet mostly named him elsewhere and
        he had no regular ruck or centre bounce work."""
        own = [self.played[club, player_id][m] for m in matches]
        cba, ruck, kick_ins = (self.share(club, player_id, matches, j) for j in ("centre_bounces", "ruck_contests", "kick_ins"))
        stops = sum((x.intercepts or 0) + (x.spoils or 0) for x in own) / len(own)
        shots = sum((x.goals or 0) + (x.behinds or 0) for x in own) / len(own)
        stats = stats_role(cba, ruck, stops, shots, kick_ins)
        common = Counter(line for x in own if (line := LINES.get(x.position))).most_common(1)
        named = common[0][0] if common and common[0][1] > len(own) // 2 else None
        if stats in ("INS", "RUC") or named is None or FANTASY_POSITION[stats] == named:
            return stats
        return "OUT" if named == "MID" else named

    def move(self, club: str, player_id: str) -> tuple[str, str] | None:
        """(role before, role now) over the club's last games; None without enough of them."""
        key = club, player_id
        if key not in self._moves:
            order, his = self.order[club], self.played[key]
            now = [m for m in order[-SWAP_NOW:] if m in his]
            before = [m for m in order[-SWAP_NOW - SWAP_BEFORE:-SWAP_NOW] if m in his]
            enough = len(now) >= SWAP_MIN_NOW and len(before) >= SWAP_MIN_BEFORE
            self._moves[key] = (self.role(club, player_id, before), self.role(club, player_id, now)) if enough else None
        return self._moves[key]

    def moved(self, club: str, before: str, now: str) -> list[str]:
        """The club's players who went from one role to the other, those with most games in the new one first."""
        recent = self.order[club][-SWAP_NOW:]
        found = [p for p in self.squad[club] if self.move(club, p) == (before, now)]
        return sorted(found, key=lambda p: (-sum(m in self.played[club, p] for m in recent), p))

    def share(self, club: str, player_id: str, matches: list[str], job: str) -> float | None:
        found = []
        for m in matches:
            value, total = getattr(self.played[club, player_id][m], COLUMN[job]), self.totals[m, club][job]
            if value is not None and total:
                found.append(value * (CBA_ATTENDERS if job == "centre_bounces" else 1) / total)
        return sum(found) / len(found) if found else None

    def absences(self, club: str, player_id: str, job: str) -> Iterator[Absence]:
        """Regular teammates missing from the club's latest game, whatever they did, with enough of the player's games
        with and since them to compare."""
        order, dates = self.order[club], self.dates[club]
        mine = [m for m in order if m in self.played[club, player_id]][-PLAYER_GAMES:]
        for mate in sorted(self.squad[club] - {player_id}):
            his = self.played[club, mate]
            if order[-1] in his or sum(m in his for m in order[-REGULAR[1]:]) < REGULAR[0]:
                continue
            games = [m for m in order if m in his]
            since = dates[games[-1]]
            together, without = [m for m in mine if m in his], [m for m in mine if dates[m] > since]
            if len(together) < MIN_WITH or len(without) < MIN_WITHOUT:
                continue
            # A ruckman is at the centre bounces too, but it isn't a midfielder who replaces him there.
            if job == "centre_bounces" and (self.share(club, mate, games[-HOLDER_GAMES:], "ruck_contests") or 0) >= RUCK_SHARE:
                continue
            held = self.share(club, mate, games[-HOLDER_GAMES:], job)
            before, now = self.share(club, player_id, together, job), self.share(club, player_id, without, job)
            if held is not None and before is not None and now is not None:
                yield Absence(mate, his[games[-1]].name, since, held, before, now)


def explain(games: Games, club: str, player_id: str, role: str, reports: dict[str, list[tuple]],
            listed: dict[str, str] | None) -> dict | None:
    """The page's possible reason, or None. `reports`: player -> [(date, injury, estimated return)], ascending;
    `listed`: each player's club this season, to tell who has left (None before a season: the games are last season's)."""
    job = JOBS.get(role)
    if job is None or not games.order.get(club):
        return None
    found = [a for a in games.absences(club, player_id, job)
             if a.held >= HOLDER_SHARE[job] and a.without_share - a.with_share >= MIN_GAIN[job]]
    if not found:
        return None
    found.sort(key=lambda a: -a.held)
    until = games.dates[club][games.order[club][-1]] + timedelta(days=REPORT_DAYS)
    players = []
    for a in found[:MAX_NAMED]:
        report = next((r for r in reversed(reports.get(a.player_id, [])) if a.since <= r[0] <= until), None)
        left = bool(listed) and listed.get(a.player_id) != club
        players.append({"name": a.name, "status": "left" if left else "injured" if report else "out",
                        "injury": report[1] if report and not left else None,
                        "estimated_return": report[2] if report and not left else None})
    # The shares are the player's with and without the one who did most of the job.
    return {"job": job, "with_share": found[0].with_share, "without_share": found[0].without_share, "players": players}


def swap(games: Games, club: str, player_id: str, role: str) -> dict | None:
    """The teammate who took the player's old role as he took theirs: {name, role: what the teammate plays now}."""
    if role not in SWAP_ROLES or not games.order.get(club):
        return None
    move = games.move(club, player_id)
    if move is None or move[1] != role or move[0] in (role, "OUT"):
        return None
    mates = games.moved(club, role, move[0])
    if not mates:
        return None
    return {"name": next(iter(games.played[club, mates[0]].values())).name, "role": move[0]}
