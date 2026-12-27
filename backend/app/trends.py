"""Player trends shaping (spec 2026-12-23-fantasy-player-trends): ranking, filters and row building over stored
player_trends rows. Pure."""
import unicodedata
from dataclasses import dataclass

VIEWS = ("movers", "points", "role", "stats")
DIRECTIONS = ("up", "down")
WINDOWS = (3, 5, 8)
DEFAULT_WINDOW = 5
ROLE_MEASURES = ("time_on_ground", "cba_share", "kick_in_share", "hitout_share")
STAT_MEASURES = ("disposals", "kicks", "handballs", "marks", "tackles", "contested_possessions", "clearances",
                 "inside_50s", "metres_gained", "intercepts", "goals")
VIEW_MEASURES = {"points": ("fantasy_points",), "role": ROLE_MEASURES, "stats": STAT_MEASURES}
MOVER_MIN_DRIVER = 1.0   # Biggest movers (impact): the first driver must be worth at least this many points, in the list's direction
MOVER_MAX_MISSED = 1     # ... and he can't have missed more than this many of his club's games
ABSENT_GAMES = 3         # in-season, a player who missed his club's last ABSENT_GAMES games is left out of every view
DEFAULT_MEASURE = {"points": "fantasy_points", "role": "cba_share", "stats": "disposals"}


@dataclass
class TrendRecord:
    player_id: str
    name: str
    team: str
    positions: list[str]
    games: int
    season_fp: float
    recent_fp: float
    impact: float | None
    unusual: float
    drivers: list[dict]
    measures: dict[str, list]
    projected_avg: float | None
    prior_games: int = 0
    last_round: int | None = None
    games_missed: int = 0


def values(record: TrendRecord, measure: str) -> tuple[float | None, float | None]:
    season, recent = (record.measures.get(measure) or [None, None])[:2]
    return season, recent


def gap(record: TrendRecord, measure: str) -> float | None:
    season, recent = values(record, measure)
    return None if season is None or recent is None else recent - season


def _real_mover(record: TrendRecord, sign: float) -> bool:
    if record.games_missed > MOVER_MAX_MISSED or not record.drivers:
        return False
    contribution = record.drivers[0].get("contribution")
    return contribution is not None and contribution * sign >= MOVER_MIN_DRIVER


def rank_records(records: list[TrendRecord], view: str, measure: str | None,
                 direction: str) -> tuple[str, list[TrendRecord]]:
    """(ranking label, records in the chosen direction, best first). Movers: by impact when any row has one, else by
    the signed largest standardised gap ("size"). Measure views: by the measure's gap."""
    sign = 1.0 if direction == "up" else -1.0
    if view == "movers":
        if any(r.impact is not None for r in records):
            label, key = "impact", (lambda r: r.impact)
            records = [r for r in records if _real_mover(r, sign)]
        else:
            label, key = "size", (lambda r: r.unusual)
    else:
        label, key = "gap", (lambda r: gap(r, measure))
    picked = [r for r in records if key(r) is not None and key(r) * sign > 0]
    picked.sort(key=lambda r: (-sign * key(r), r.name))
    return label, picked


def _fold(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c)).lower().strip()


def matches(record: TrendRecord, position: str | None, q: str | None) -> bool:
    if position and position not in record.positions:
        return False
    words = _fold(q or "").split()
    return all(w in _fold(record.name) for w in words)
