"""Fantasy defence vs position (DvP): how AFL Fantasy players score against each club, overall and by the
position he was named in, from home-and-away player_matches rows. Pure.

Each score is compared with the player's own usual score, so a club isn't marked down for having faced better players.
His usual score is his average over his other games this season; while he has fewer than BASELINE_GAMES of those, his
latest games of last season make up the number (so round 1 works). Games under MIN_TOG% time on ground (injuries,
substitutes) are left out throughout.

Position: the line he was named in on that game's team sheet, one per game. Named on the bench (about one in five): his
most recent on-field listing, else his next one. Using his most common listing of the last five instead describes what
players did (centre bounces, ruck contests, points) no better to speak of, so the sheet stands (checked 2026-12-27).
The exception is kick-ins: whoever took KICK_IN_SHARE of his club's that game was defending, whatever the sheet says,
unless he was also a regular at the centre bounces or in the ruck (as on DPP watch, but judged on the game itself:
over 2021-2026 those games look like a defender's, while a player who only took kick-ins in recent weeks doesn't)."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from app.roles import CBA_ATTENDERS, round_label

GROUPS = ("ALL", "DEF", "MID", "RUC", "FWD")
MIN_TOG = 50
BASELINE_GAMES = 5
MIN_BASELINE = 3             # fewer games than this to compare with: his score counts, his difference doesn't
LAST_GAMES = 5
LINES = {**dict.fromkeys(("FB", "BPL", "BPR", "CHB", "HBFL", "HBFR"), "DEF"),
         **dict.fromkeys(("C", "WL", "WR", "R", "RR"), "MID"), "RK": "RUC",
         **dict.fromkeys(("FF", "FPL", "FPR", "CHF", "HFFL", "HFFR"), "FWD")}   # INT, SUB, EMERG: on the bench
# Taking his club's kick-ins means defence whatever the team sheet says, unless he is also a regular at the centre bounces
# (Daicos, Wanganeen-Milera). 2022-2026: of 11 called outside midfield with 20%+ of the kick-ins, none gained MID.
KICK_IN_SHARE = 0.1
CBA_SHARE = 0.35             # a regular at the centre bounces: inside midfield
RUCK_SHARE = 0.3
SHORT_SEASON = 2020          # 20% shorter quarters: its scores never stand in for a player's usual score


@dataclass(frozen=True)
class DvpGame:
    player_id: str
    opponent: str                # the club that conceded the score (AFL Tables name)
    team: str                    # his club
    match_id: str
    round: int
    date: date
    line: str | None             # DEF / MID / RUC / FWD (None: never named on the field)
    fantasy: int


@dataclass(frozen=True)
class DvpRow:
    """A player_matches row; `season` tells this season's games from the one before."""
    player_id: str
    opponent: str
    team: str
    match_id: str
    season: int
    round: int
    date: date
    position: str | None
    time_on_ground: float | None
    fantasy: int | None
    cba: int | None = None
    ruck: int | None = None
    kick_ins: int | None = None


def _share(value: int | None, total: float) -> float:
    return (value or 0) / total if total else 0.0


def game_line(position: str | None, cba: float, ruck: float, kick_ins: float) -> str | None:
    """The line he played that game: defence if he took the kick-ins, else where he was named (None: the bench)."""
    if kick_ins >= KICK_IN_SHARE and cba < CBA_SHARE and ruck < RUCK_SHARE:
        return "DEF"
    return LINES.get(position)


def prepare(rows: list[DvpRow], season: int) -> tuple[list[DvpGame], dict[str, list[int]]]:
    """(the season's games that count, each player's scores the season before, latest first) from two seasons' rows."""
    by_player: dict[str, list[DvpRow]] = defaultdict(list)
    totals: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0, 0])   # the club's CBAs, ruck contests, kick-ins
    for x in rows:
        for i, value in enumerate((x.cba, x.ruck, x.kick_ins)):
            totals[x.match_id, x.team][i] += value or 0
    for x in sorted(rows, key=lambda x: x.date):
        by_player[x.player_id].append(x)
    games, previous = [], defaultdict(list)
    for player, own in by_player.items():
        named = []
        for x in own:
            cba, ruck, kick_ins = totals[x.match_id, x.team]
            named.append(game_line(x.position, _share(x.cba, cba / CBA_ATTENDERS), _share(x.ruck, ruck),
                                   _share(x.kick_ins, kick_ins)))
        for i, x in enumerate(own):
            if x.fantasy is None or (x.time_on_ground or 0) < MIN_TOG:
                continue
            if x.season == season:
                line = next((n for n in (*reversed(named[:i + 1]), *named[i + 1:]) if n), None)
                games.append(DvpGame(player, x.opponent, x.team, x.match_id, x.round, x.date, line, x.fantasy))
            elif x.season != SHORT_SEASON:
                previous[player].insert(0, x.fantasy)
    return games, dict(previous)


def _summary(rows: list[tuple[int, float | None]]) -> dict:
    """Average score, average difference from the players' usual scores, and how many scores."""
    diffs = [d for _, d in rows if d is not None]
    return {"avg": sum(p for p, _ in rows) / len(rows) if rows else None,
            "diff": sum(diffs) / len(diffs) if diffs else None, "scores": len(rows)}


def differences(games: list[DvpGame], previous: dict[str, list[int]]) -> list[float | None]:
    """Each game's score minus the player's usual score (None without enough games to compare with). `previous`: his
    scores last season, latest first."""
    total: dict[str, int] = defaultdict(int)
    count: dict[str, int] = defaultdict(int)
    for x in games:
        total[x.player_id] += x.fantasy
        count[x.player_id] += 1
    out = []
    for x in games:
        others, points = count[x.player_id] - 1, total[x.player_id] - x.fantasy
        extra = previous.get(x.player_id, [])[:max(0, BASELINE_GAMES - others)]
        n = others + len(extra)
        out.append(x.fantasy - (points + sum(extra)) / n if n >= MIN_BASELINE else None)
    return out


def match_ups(games: list[DvpGame], previous: dict[str, list[int]], positions: dict[str, list[str]],
              opponents: dict[str, str]) -> dict[str, dict]:
    """{player: {position, diff}}: how players in his position have scored against his next opponent (`opponents`), as
    build_dvp's season figure. His position: of his AFL Fantasy ones (`positions`), the line he played most in his last
    LAST_GAMES of `games`, else the first; without any, that line."""
    scores: dict[tuple[str, str], list[tuple[int, float | None]]] = defaultdict(list)
    lines: dict[str, list[str]] = defaultdict(list)
    for x, diff in sorted(zip(games, differences(games, previous)), key=lambda g: g[0].date, reverse=True):
        if x.line:
            scores[x.opponent, x.line].append((x.fantasy, diff))
            lines[x.player_id].append(x.line)
    out = {}
    for player, opponent in opponents.items():
        recent, own = lines[player][:LAST_GAMES], positions.get(player, [])
        played = [line for line in recent if not own or line in own]
        position = max(played, key=played.count) if played else own[0] if own else None
        diff = _summary(scores[opponent, position])["diff"] if position else None
        if diff is not None:
            out[player] = {"position": position, "diff": diff}
    return out


def build_dvp(games: list[DvpGame], previous: dict[str, list[int]]) -> dict:
    """{rounds, league, teams}: per club and position the season, the club's last LAST_GAMES games, and every round
    (aligned with rounds; `opponent` None = bye)."""
    rounds = sorted({x.round for x in games})
    fixtures: dict[str, dict[int, tuple[date, str]]] = defaultdict(dict)   # club -> round -> (date, opponent)
    scores: dict[tuple[str, str], dict[int, list]] = defaultdict(lambda: defaultdict(list))
    pooled: dict[str, list] = defaultdict(list)
    for x, diff in zip(games, differences(games, previous)):
        fixtures[x.opponent][x.round] = (x.date, x.team)
        for group in ("ALL", x.line) if x.line else ("ALL",):
            scores[x.opponent, group][x.round].append((x.fantasy, diff))
            pooled[group].append((x.fantasy, diff))
    teams = []
    for club in sorted(fixtures):
        played = fixtures[club]
        recent = sorted(played, key=lambda r: played[r][0], reverse=True)[:LAST_GAMES]
        cells = []
        for g in GROUPS:
            own = scores[club, g]
            cells.append({
                "position": g,
                "season": _summary([s for r in played for s in own.get(r, [])]),
                "last": _summary([s for r in recent for s in own.get(r, [])]),
                "rounds": [{"opponent": played[r][1] if r in played else None, **_summary(own.get(r, []))} for r in rounds],
            })
        teams.append({"team": club, "games": len(played), "cells": cells})
    return {"rounds": [{"round": r, "label": round_label(r)} for r in rounds],
            "league": {g: _summary(pooled[g])["avg"] for g in GROUPS}, "teams": teams}
