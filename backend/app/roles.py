"""Fantasy data shaping (spec 2026-12-24-fantasy-role-data): per-player round grids of AFL Fantasy points, centre
bounce attendances, kick-ins (with play-ons) and ruck contests from a season's home-and-away player_matches rows. Pure."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

STATS = ("fantasy", "cba", "kickins", "ruck")
FIRST_SEASON = 2021
CBA_ATTENDERS = 4   # a club sends four players to each centre bounce (as player trends)


@dataclass(frozen=True)
class RoleGame:
    player_id: str
    name: str
    team: str
    round: int
    date: date
    cba: int | None
    kick_ins: int | None
    play_on: int | None
    ruck: int | None
    fantasy: int | None = None   # AFL Fantasy points
    hitouts: int | None = None   # shown beside ruck contests ("31/12"), as play-ons beside kick-ins


FIELD = {"fantasy": "fantasy", "cba": "cba", "kickins": "kick_ins", "ruck": "ruck"}


def round_label(round_: int) -> str:
    return "OR" if round_ == 0 else f"R{round_}"


def _club_totals(games: list[RoleGame], field: str) -> dict[tuple[str, int], int | None]:
    """(team, round) -> the club's total of `field`; None when no player of the club has it recorded."""
    totals: dict[tuple[str, int], int | None] = {}
    for x in games:
        v, key = getattr(x, field), (x.team, x.round)
        if v is None:
            totals.setdefault(key, None)
        else:
            totals[key] = (totals.get(key) or 0) + v
    return totals


def _share(value: int | None, total: int | None, stat: str) -> float | None:
    if value is None or not total:
        return None
    return value / (total / CBA_ATTENDERS) if stat == "cba" else value / total


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def build_board(games: list[RoleGame], stat: str, team: str | None) -> tuple[list[dict], list[dict]]:
    """(rounds, players) for one stat. Players: everyone with at least one of the stat this season, at the club he
    played for most recently; filtered to `team` when given. Cells align with rounds: played, dnp (his club played,
    he didn't) or bye (his club didn't play)."""
    field = FIELD[stat]
    rounds = sorted({x.round for x in games})
    club_rounds: dict[str, set[int]] = defaultdict(set)
    for x in games:
        club_rounds[x.team].add(x.round)
    totals = _club_totals(games, field)
    by_player: dict[str, list[RoleGame]] = defaultdict(list)
    for x in games:
        by_player[x.player_id].append(x)

    players = []
    for pid, own in by_player.items():
        if sum(getattr(x, field) or 0 for x in own) <= 0:
            continue
        latest = max(own, key=lambda x: (x.date, x.round))
        if team is not None and latest.team != team:
            continue
        played = {x.round: x for x in own}
        cells, shares, counts = [], [], []
        for r in rounds:
            x = played.get(r)
            if x is None:
                status = "dnp" if r in club_rounds[latest.team] else "bye"
                cells.append({"round": r, "status": status, "count": None, "share": None, "play_on": None,
                              "hitouts": None})
                continue
            count = getattr(x, field)
            share = _share(count, totals.get((x.team, r)), stat)
            cells.append({"round": r, "status": "played", "count": count, "share": share,
                          "play_on": x.play_on if stat == "kickins" else None,
                          "hitouts": x.hitouts if stat == "ruck" else None})
            if count is not None:
                counts.append(count)
            if share is not None:
                shares.append(share)
        total = sum(counts)
        total_po = sum(x.play_on or 0 for x in own) if stat == "kickins" else None
        total_ho = sum(x.hitouts or 0 for x in own) if stat == "ruck" else None
        players.append({
            "player_id": pid, "name": latest.name, "team": latest.team, "games": len(own),
            "avg_share": _mean(shares), "avg_count": _mean(counts),
            "play_on_pct": (total_po / total if total else None) if stat == "kickins" else None,
            "hitout_pct": (total_ho / total if total else None) if stat == "ruck" else None,
            "total": total, "total_play_on": total_po, "total_hitouts": total_ho, "cells": cells,
        })
    key = "avg_count" if stat in ("kickins", "fantasy") else "avg_share"
    players.sort(key=lambda p: (p[key] is None, -(p[key] or 0), p["name"]))
    return [{"round": r, "label": round_label(r)} for r in rounds], players
