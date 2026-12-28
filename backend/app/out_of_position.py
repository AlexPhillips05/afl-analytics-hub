"""DPP watch (/fantasy/dpp-watch), "out of position" in the code: players whose AFL Fantasy positions don't include the role they have been playing. Pure.

The role comes from each player's last few games (`window`: WINDOWS; at least MIN_TOG% on the ground), two ways:
- the team sheet: the position he was named in for more than half of them (the bench says nothing);
- his stats: ruck contest share, centre bounce share, kick-in share, then intercepts + spoils against scoring shots.
Agreeing makes the evidence "strong", one alone "possible"; but CLEAR_CBA_SHARE of the centre bounces is strong whatever
the sheet says (Sparrow 2026: named on the bench, attending 70%). Outside midfield is what the stats say when nothing stands
out, so it is never called on them alone; and a team sheet his stats contradict (named forward, still at the centre
bounces) isn't called at all: AFL Fantasy agreed with only 21% of those. Cut-offs from 2021-2023 team sheets, refined on
the test below: validate_out_of_position.py (data_pipeline) checks the calls against AFL Fantasy's own position updates
of 2022-2026 (strong 62%, possible 38% given the position in the very next update). `check_update` is that test for one
update, shared by the script and the page's Position updates view."""
from collections import Counter, defaultdict
from collections.abc import Container
from dataclasses import dataclass
from datetime import date

from app.dvp import CBA_SHARE, KICK_IN_SHARE, LINES, MIN_TOG, RUCK_SHARE
from app.roles import CBA_ATTENDERS
from app.trends import ABSENT_GAMES, DEFAULT_WINDOW

FIRST_SEASON = 2022          # AFL Fantasy's own positions; earlier ones are our guess from the team sheet
MIN_GAMES = 3
CLEAR_CBA_SHARE = 0.55       # 2022-2026, last 5 games: 8 of 10 the sheet didn't back got MID in the next update
PART_CBA_SHARE = 0.25        # a part-timer at the centre bounces is neither forward nor defender
SHOT_WEIGHT = 3              # defender score = intercepts + spoils - 3 x scoring shots
DEFENDER_FROM = 5
FORWARD_TO = -1              # and at least FORWARD_SHOTS scoring shots a game
FORWARD_SHOTS = 1
FANTASY_POSITION = {"DEF": "DEF", "INS": "MID", "OUT": "MID", "RUC": "RUC", "FWD": "FWD"}
# How roles compare for a player's score, in points a game, from the same players in both roles in one season (2021-2026,
# 4+ games each): outside midfield to defence +2.7 (140 players), inside midfield to defence -6.3 (54), forward to
# defence +3.6 (81), outside to inside midfield +10.4 (123), forward to outside midfield +0.2 (181), ruck to forward -11.1 (27).
# Average scores by role say otherwise (outside midfield above defence) only because different players fill them.
ROLE_VALUE = {"FWD": 0, "OUT": 1, "DEF": 4, "INS": 10, "RUC": 11}


@dataclass(frozen=True)
class RoleRow:
    """A player_matches row, home-and-away."""
    player_id: str
    name: str
    team: str
    match_id: str
    season: int
    round: int
    date: date
    position: str | None
    time_on_ground: float | None
    fantasy: int | None
    cba: int | None
    ruck: int | None
    intercepts: int | None
    spoils: int | None
    goals: int | None
    behinds: int | None
    kick_ins: int | None = None


def _mean(values) -> float | None:
    kept = [v for v in values if v is not None]
    return sum(kept) / len(kept) if kept else None


def _total(*values) -> int | None:
    return None if any(v is None for v in values) else sum(values)


def stats_role(cba: float | None, ruck: float | None, stops: float | None, shots: float | None,
               kick_ins: float | None = None) -> str:
    if (ruck or 0) >= RUCK_SHARE:
        return "RUC"
    if (cba or 0) >= CBA_SHARE:
        return "INS"
    if (kick_ins or 0) >= KICK_IN_SHARE:
        return "DEF"
    if (cba or 0) >= PART_CBA_SHARE:
        return "OUT"
    score = (stops or 0) - SHOT_WEIGHT * (shots or 0)
    if score >= DEFENDER_FROM:
        return "DEF"
    return "FWD" if score <= FORWARD_TO and (shots or 0) >= FORWARD_SHOTS else "OUT"


def judge(listed: list[str], named: str | None, stats: str, cba: float | None = None) -> tuple[str, str] | None:
    """(role, evidence) when the role isn't among his listed positions; None when there is nothing to say."""
    if named is not None and FANTASY_POSITION[stats] == named:
        return None if named in listed else (stats, "strong")
    if stats == "INS" and (cba or 0) >= CLEAR_CBA_SHARE and "MID" not in listed:
        return stats, "strong"
    if stats != "OUT" and FANTASY_POSITION[stats] not in listed:
        return stats, "possible"
    if stats == "OUT" and named is not None and named not in listed:
        return named, "possible"
    return None


def midfield_kind(before: list[tuple[str | None, float | None]]) -> str:
    """Whether a listed midfielder was an inside or outside one, from (named line, centre bounce share) of his games
    before the window. Without MIN_GAMES of them we can't tell: inside, so a move away isn't talked up."""
    if len(before) < MIN_GAMES:
        return "INS"
    shares = [cba or 0 for line, cba in before if line == "MID" or (cba or 0) >= CBA_SHARE]
    return "INS" if shares and sum(shares) / len(shares) >= CBA_SHARE else "OUT"


def absent(last: RoleRow, club_games: dict[tuple[str, int], set], season: int) -> bool:
    """Whether he has missed his club's last ABSENT_GAMES games or more, at least one of them this season (missing the
    end of last season says nothing about round 1). `club_games`: (club, season) -> {(date, match)}."""
    missed = [s for s in (season - 1, season) for day, _ in club_games.get((last.team, s), ()) if day > last.date]
    return len(missed) >= ABSENT_GAMES and season in missed


def find(rows: list[RoleRow], positions: dict[str, list[str]], season: int, after_round: int,
         window: int = DEFAULT_WINDOW, injured: Container[str] = ()) -> dict:
    """{typical, players}: everyone out of position after `after_round` of `season` (-1 = before it starts, on the season
    before). `rows`: that season's and the one before's; `positions`: AFL Fantasy's, in force for the next round.
    `injured`: players on the injury list, left out, as are those who have stopped playing (`absent`)."""
    rows = [x for x in rows if x.season < season or x.round <= after_round]
    totals: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0, 0])
    club_games: dict[tuple[str, int], set] = defaultdict(set)
    appeared: dict[str, RoleRow] = {}                          # his last game, however short
    for x in rows:
        totals[x.match_id, x.team][0] += x.cba or 0
        totals[x.match_id, x.team][1] += x.ruck or 0
        totals[x.match_id, x.team][2] += x.kick_ins or 0
        club_games[x.team, x.season].add((x.date, x.match_id))
        if x.player_id not in appeared or x.date > appeared[x.player_id].date:
            appeared[x.player_id] = x
    by_player: dict[str, list[RoleRow]] = defaultdict(list)
    for x in sorted(rows, key=lambda x: x.date):
        if x.player_id in positions and x.fantasy is not None and (x.time_on_ground or 0) >= MIN_TOG:
            by_player[x.player_id].append(x)

    def cba_share(x: RoleRow) -> float | None:
        total = totals[x.match_id, x.team][0]
        return x.cba / (total / CBA_ATTENDERS) if x.cba is not None and total else None

    basis = season if after_round >= 0 else season - 1
    scores: dict[str, list[int]] = defaultdict(list)
    players = []
    for pid, own in by_player.items():
        listed = positions[pid]
        for x in own:
            if x.season == basis:
                for p in listed:
                    scores[p].append(x.fantasy)
        last = own[-1]
        recent = own[-window:]
        if len(recent) < MIN_GAMES or not listed or pid in injured or absent(appeared[pid], club_games, season):
            continue
        cba = _mean([cba_share(x) for x in recent])
        ruck = _mean([x.ruck / t if x.ruck is not None and (t := totals[x.match_id, x.team][1]) else None for x in recent])
        kick_ins = _mean([x.kick_ins / t if x.kick_ins is not None and (t := totals[x.match_id, x.team][2]) else None
                          for x in recent])
        stops = _mean([_total(x.intercepts, x.spoils) for x in recent])
        shots = _mean([_total(x.goals, x.behinds) for x in recent])
        common = Counter(line for x in recent if (line := LINES.get(x.position))).most_common(1)
        named, times = common[0] if common and common[0][1] > window // 2 else (None, 0)
        call = judge(listed, named, stats_role(cba, ruck, stops, shots, kick_ins), cba)
        if call is None:
            continue
        role, evidence = call
        # Compared with the best-paying position he is listed at; a midfielder with the kind he was.
        kind = midfield_kind([(LINES.get(x.position), cba_share(x)) for x in own[:-window]]) if "MID" in listed else None
        best = max(listed, key=lambda p: ROLE_VALUE[kind if p == "MID" else p])
        players.append({
            "player_id": pid, "name": last.name, "team": last.team, "listed": listed, "role": role,
            "evidence": evidence, "group": "target" if ROLE_VALUE[role] > ROLE_VALUE[kind if best == "MID" else best] else "careful",
            "named": named, "named_games": times, "games": len(recent), "last_round": last.round,
            "cba_share": cba, "ruck_share": ruck, "kick_in_share": kick_ins, "stops": stops, "shots": shots,
            "recent_avg": _mean([x.fantasy for x in recent]), "compared_with": best,
            "was": kind if best == "MID" else None,
        })
    players.sort(key=lambda p: (p["evidence"] != "strong", -p["recent_avg"], p["name"]))
    return {"typical": {p: _mean(scores[p]) for p in ("DEF", "MID", "RUC", "FWD")}, "players": players}


def check_update(rows: list[RoleRow], held: dict[str, list[str]], after: dict[str, list[str]], season: int,
                 rounds: list[int], window: int = DEFAULT_WINDOW,
                 injured: dict[int, Container[str]] | None = None) -> dict:
    """{gained, calls}: one AFL Fantasy update against the calls made before it. `held` / `after`: positions before and
    after it; `rounds`: the boards since the update before, ascending, the last being the one just before this update.

    gained: a row per position added. `call` is strong / possible (flagged for that position on the last board), earlier
    (only on a board before it), missed, or unlisted (no AFL Fantasy positions before, so he couldn't be flagged; one row,
    position None). calls: the last board's players, each with `hit`: given that position in this update."""
    flagged: dict[tuple[str, str], tuple[int, dict]] = {}      # the latest board that called it
    last: list[dict] = []
    for r in rounds:
        last = find(rows, held, season, r, window, (injured or {}).get(r, ()))["players"]
        for p in last:
            flagged[p["player_id"], FANTASY_POSITION[p["role"]]] = (r, p)
    gained = []
    for pid, now in after.items():
        before = held.get(pid)
        for position in [None] if before is None else [x for x in now if x not in before]:
            row = {"player_id": pid, "before": before or [], "after": now, "position": position,
                   "call": "unlisted" if before is None else "missed", "role": None, "flagged_round": None, "flagged_team": None}
            if (found := flagged.get((pid, position))) is not None:
                r, p = found
                row |= {"call": p["evidence"] if r == rounds[-1] else "earlier", "role": p["role"], "flagged_round": r,
                        "flagged_team": p["team"]}
            gained.append(row)
    added = {(g["player_id"], g["position"]) for g in gained}
    return {"gained": gained,
            "calls": [p | {"hit": (p["player_id"], FANTASY_POSITION[p["role"]]) in added} for p in last]}
