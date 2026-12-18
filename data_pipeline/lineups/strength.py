"""Lineup strength: the sum of the players' values, the substitute at a partial weight. Pure.

Size rule: an expected lineup is filled to the slot weight the team's baseline actually measured (`slots` from
`match_strengths`, averaged by `baseline.current_sizes`), not the constant LINEUP_SIZE. 2023-25 lineups were 22 players
plus a SUB (22.4); 2026 games have no substitute (23 full-weight players). Filling 22.4 against a 23-slot baseline
cost about 20 Elo per side for nothing real.
"""
import pandas as pd

from lineups.values import SUB

# The substitute's share of a full game: subs average 31% time on ground since 2023 vs ~80% for everyone else.
W_SUB = 0.4
LINEUP_SIZE = 22 + W_SUB
EMERG = "EMERG"


def slot_weight(position) -> float:
    return W_SUB if position == SUB else 1.0


def match_strengths(games: pd.DataFrame, values: pd.Series) -> pd.DataFrame:
    """Each team's lineup strength in each played match: match_id, season, date, team, strength, slots (the sum of
    the slot weights: 23.0 with no sub, 22.4 with one; match order kept)."""
    slots = games["position"].map(slot_weight)
    frame = games[["match_id", "season", "date", "team"]].assign(strength=values * slots, slots=slots)
    return frame.groupby(["match_id", "season", "date", "team"], sort=False, as_index=False)[["strength", "slots"]].sum()


def sheet_strength(values: dict[str, float], players: list[tuple[str, str | None]], replacement: float) -> float:
    """A final team sheet: every named player at weight 1, the sub at W_SUB, emergencies left out."""
    return sum(values.get(pid, replacement) * slot_weight(pos) for pid, pos in players if pos != EMERG)


def expected_strength(values: dict[str, float], chances: list[tuple[str, float]], replacement: float,
                      size: float = LINEUP_SIZE) -> float | None:
    """An expected lineup: most likely players first, each at weight = his chance of playing, until the weights fill
    `size` (the last one partly). If all the chances add up to less than `size` they are scaled up to it. None when
    nobody has a chance."""
    ranked = sorted(((c, pid) for pid, c in chances if c > 0), reverse=True)
    total = sum(c for c, _ in ranked)
    if total <= 0:
        return None
    scale = size / total if total < size else 1.0
    filled = strength = 0.0
    for c, pid in ranked:
        w = min(c * scale, size - filled)
        if w <= 0:
            break
        strength += w * values.get(pid, replacement)
        filled += w
    return strength
