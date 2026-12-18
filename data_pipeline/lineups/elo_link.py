"""Phase 2: each match's lineup diff (phase 1's delta, home − away) attached to the Elo engine's matches."""
import dataclasses

import pandas as pd

from elo.models import MatchResult
from lineups.model import LineupSettings, build_lineup_diff


def match_lineup_diffs(games: pd.DataFrame, matches: list[MatchResult], settings: LineupSettings,
                       replacement: float) -> dict[str, float]:
    """match_id -> home lineup delta − away lineup delta (0 for a match without player data)."""
    frame = pd.DataFrame({"match_id": [m.match_id for m in matches], "home_team": [m.home_team for m in matches],
                          "away_team": [m.away_team for m in matches]})
    diffs = build_lineup_diff(games, frame, settings, replacement)
    return dict(zip(frame["match_id"], diffs.astype(float)))


def with_lineup_diffs(matches: list[MatchResult], diffs: dict[str, float]) -> list[MatchResult]:
    return [dataclasses.replace(m, lineup_diff=float(diffs.get(m.match_id, 0.0))) for m in matches]
