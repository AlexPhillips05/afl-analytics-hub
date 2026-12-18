"""Who is out, in, back or new against each club's recent games, with the effect in Elo points. Pure.

Tags (one club's notes at one game; "lineup" = named final team, or expected players with chance >= IN_THRESHOLD):
- out: played the club's last game, not in this lineup, still on the club's list -> -beta (v - r)
- left: played the club's last game, not on the club's list this season (lists known) -> -beta (v - r)
- back: in this lineup, not in the last game, has played for the club before -> +beta (v - r)
- new: in this lineup, has never played for the club -> +beta (v - r)
- out_since: not in the last game or this lineup, played >= OUT_SINCE_MIN of the club's last games, still listed
  (when lists are known); no Elo effect; `since` = round label of his last game for the club.
"""
from collections import deque
from dataclasses import dataclass

import pandas as pd

IN_THRESHOLD = 0.5      # a weight (chance or slot) at least this counts as playing
MIN_EFFECT = 1.0        # Elo points: smaller effects aren't worth naming
OUT_SINCE_MIN = 3       # games played of the recent window


@dataclass(frozen=True)
class ClubHistory:
    previous: frozenset[str]                                # players in the club's last game
    ever: frozenset[str]                                    # everyone who has played for the club
    recent: tuple[tuple[int, str, frozenset[str]], ...]     # last games: (season, round_code, players), oldest first


class NoteState:
    """Walks games in order. Note-time queries see only games already added."""

    def __init__(self, recent_games: int = 8):
        self._recent_games = recent_games
        self._recent: dict[str, deque] = {}
        self._ever: dict[str, set[str]] = {}
        self._values: dict[str, float] = {}

    def history(self, team: str) -> ClubHistory:
        recent = tuple(self._recent.get(team, ()))
        return ClubHistory(recent[-1][2] if recent else frozenset(), frozenset(self._ever.get(team, ())), recent)

    def value(self, player_id: str, replacement: float) -> float:
        return self._values.get(player_id, replacement)

    def add_match(self, match_rows: pd.DataFrame, values_after: pd.Series) -> None:
        """match_rows: one match's player_matches rows (match_id, season, round_code, team, player_id);
        values_after: value_after for those rows (same index)."""
        season, code = int(match_rows["season"].iloc[0]), str(match_rows["round_code"].iloc[0])
        for team, group in match_rows.groupby("team", sort=False):
            players = frozenset(group["player_id"])
            self._recent.setdefault(team, deque(maxlen=self._recent_games)).append((season, code, players))
            self._ever.setdefault(team, set()).update(players)
        for pid, v in zip(match_rows["player_id"], values_after):
            self._values[pid] = float(v)


def _label(entry_season: int, code: str, season: int) -> str:
    return code if entry_season == season else f"{entry_season} {code}"


def lineup_notes(team: str, players: list[tuple[str, float]], history: ClubHistory, value, beta: float,
                 replacement: float, names: dict[str, str], season: int, listed: set[str] | None,
                 top: int = 3, top_since: int = 2) -> list[dict]:
    """Up to `top` Elo notes (largest |effect| first), then up to `top_since` out_since notes (highest value first).
    `value(player_id) -> float`; `listed` None = no list known."""
    playing = {pid for pid, w in players if w >= IN_THRESHOLD}
    elo = []
    for pid in history.previous - playing:
        change = "left" if listed is not None and pid not in listed else "out"
        elo.append((pid, change, -beta * (value(pid) - replacement)))
    for pid in playing - history.previous:
        elo.append((pid, "back" if pid in history.ever else "new", beta * (value(pid) - replacement)))
    elo = sorted((n for n in elo if abs(n[2]) >= MIN_EFFECT), key=lambda n: (-abs(n[2]), n[0]))[:top]
    out = [{"team": team, "player": names.get(pid, pid), "change": change, "elo": round(e, 1), "since": None}
           for pid, change, e in elo]

    played: dict[str, int] = {}
    last: dict[str, tuple[int, str]] = {}
    for s, code, pids in history.recent:                       # oldest first, so `last` ends at the latest game
        for pid in pids:
            played[pid] = played.get(pid, 0) + 1
            last[pid] = (s, code)
    away = [pid for pid, n in played.items()
            if n >= OUT_SINCE_MIN and pid not in history.previous and pid not in playing
            and (listed is None or pid in listed)]
    away.sort(key=lambda pid: (-value(pid), pid))
    out += [{"team": team, "player": names.get(pid, pid), "change": "out_since", "elo": None,
             "since": _label(*last[pid], season)} for pid in away[:top_since]]
    return out


def game_notes(home_notes: list[dict], away_notes: list[dict]) -> list[dict]:
    """Both clubs' elo notes by |elo| desc, then the out_since notes."""
    both = home_notes + away_notes
    elo = sorted((n for n in both if n["elo"] is not None), key=lambda n: -abs(n["elo"]))
    return elo + [n for n in both if n["elo"] is None]
