"""Each unplayed game's lineup adjustment: team sheet, expected lineup or none. Pure.

The baseline is built from actual lineups. Expected lineups are built from chances of playing, and those are diluted
toward fringe players and flatten with the horizon, so an expected side sits well below its baseline for every club.
Only the club-relative part is information. Two rules follow:
- Size: an expected lineup fills the slot weight the team's baseline measured (`sizes`), default LINEUP_SIZE.
- Centring: within each (season, round) the mean adjustment of all EXPECTED sides is subtracted from each of them.
  Sheet sides and sides without data are untouched; notes (player effects) are unchanged; the gap between two expected
  sides is unchanged.
"""
from dataclasses import dataclass, field

import pandas as pd

from lineups.notes import NoteState, game_notes, lineup_notes
from lineups.strength import EMERG, LINEUP_SIZE, expected_strength, sheet_strength

SHEET, EXPECTED, NONE = "sheet", "expected", "none"
FINAL_TEAM = "FINAL_TEAM"


@dataclass(frozen=True)
class SideLineup:
    source: str
    strength: float | None
    players: list[tuple[str, float]] = field(default_factory=list)   # (player_id, chance of playing: 1 for a player named in a final team)


@dataclass(frozen=True)
class GameLineup:
    home: float | None      # Elo points
    away: float | None
    source: str
    notes: list[dict]


def side_lineup(sheet: pd.DataFrame | None, chances: dict[str, float] | None, values: dict[str, float],
                replacement: float, size: float = LINEUP_SIZE) -> SideLineup:
    """Final team sheet -> SHEET. Extended squad (not final) -> EXPECTED over the named players (chance from the round
    projection, else 1). No sheet but chances -> EXPECTED over the list. Else NONE."""
    if sheet is not None and len(sheet):
        named = list(zip(sheet["player_id"], sheet["position"]))
        if (sheet["team_status"] == FINAL_TEAM).all():
            players = [(pid, 1.0) for pid, pos in named if pos != EMERG]
            return SideLineup(SHEET, sheet_strength(values, named, replacement), players)
        players = [(pid, (chances or {}).get(pid, 1.0)) for pid, _ in named]
        return SideLineup(EXPECTED, expected_strength(values, players, replacement, size=size), players)
    if chances:
        players = list(chances.items())
        strength = expected_strength(values, players, replacement, size=size)
        if strength is not None:
            return SideLineup(EXPECTED, strength, players)
    return SideLineup(NONE, None)


def _game_source(home: str, away: str) -> str:
    """Both sides adjusted from the same source -> that source; neither adjusted -> none; anything else -> expected."""
    if home == away:
        return home
    return EXPECTED


def centre_expected(sides: dict[str, tuple[float | None, float | None, str, str]],
                    rounds: dict[str, tuple[int, int]]) -> dict[str, tuple[float | None, float | None]]:
    """`sides`: fixture_id -> (home adjustment, away adjustment, home source, away source). Within each round, subtract
    the mean adjustment of the EXPECTED sides from each of them. Other sides, and fixtures with no round, are kept."""
    totals: dict[tuple[int, int], list[float]] = {}
    for fid, (home, away, hsrc, asrc) in sides.items():
        if fid in rounds:
            for adj, src in ((home, hsrc), (away, asrc)):
                if adj is not None and src == EXPECTED:
                    totals.setdefault(rounds[fid], []).append(adj)
    mean = {key: sum(v) / len(v) for key, v in totals.items()}

    def fix(adj, src, fid):
        if adj is None or src != EXPECTED or fid not in rounds:
            return adj
        return adj - mean[rounds[fid]]

    return {fid: (fix(h, hs, fid), fix(a, as_, fid)) for fid, (h, a, hs, as_) in sides.items()}


def game_lineups(fixtures: list[tuple[str, str, str]], sheets: pd.DataFrame, chances: pd.DataFrame,
                 values: dict[str, float], replacement: float, baselines: dict[str, float], beta: float,
                 state: NoteState, lists: dict[tuple[int, str], set[str]], names: dict[str, str],
                 sizes: dict[str, float], rounds: dict[str, tuple[int, int]]) -> dict[str, GameLineup]:
    """fixture_id -> GameLineup. A side's adjustment = beta x (strength − its baseline); None without either.
    Expected lineups fill their team's size and are centred per round (see the module docstring)."""
    sheet_by = {key: g for key, g in sheets.groupby(["fixture_id", "team"])} if len(sheets) else {}
    chance_by = ({key: dict(zip(g["player_id"], g["chance"])) for key, g in chances.groupby(["fixture_id", "team"])}
                 if len(chances) else {})
    raw, notes_by, sources = {}, {}, {}
    for fid, home, away in fixtures:
        adjust, used, side_notes = [], [], []
        season = rounds[fid][0] if fid in rounds else 0
        for team in (home, away):
            side = side_lineup(sheet_by.get((fid, team)), chance_by.get((fid, team)), values, replacement,
                             sizes.get(team, LINEUP_SIZE))
            if side.strength is None or team not in baselines:
                adjust.append(None)
                used.append(NONE)          # no adjustment: the side contributed nothing, whatever data it had
                continue
            used.append(side.source)
            adjust.append(beta * (side.strength - baselines[team]))
            side_notes.append(lineup_notes(team, side.players, state.history(team),
                                           lambda p: state.value(p, replacement), beta, replacement, names, season,
                                           lists.get((season, team))))
        notes = game_notes(sum(side_notes, []), [])
        raw[fid] = (adjust[0], adjust[1], used[0], used[1])
        notes_by[fid], sources[fid] = notes, _game_source(*used)
    centred = centre_expected(raw, rounds)
    return {fid: GameLineup(centred[fid][0], centred[fid][1], sources[fid], notes_by[fid]) for fid in raw}
