"""Lineup adjustments for a ladder calibration checkpoint, using only what was expected at the time. Pure.

At a checkpoint (the moment the next round began) the next round's games use the sides that actually played (the
live ladder's last run before a round has the team sheets). Every later game, including a postponed game from an
earlier round, uses an expected lineup from each player's chance of playing. Expected sides fill their team's
baseline size and are centred on each round's league mean, as live (lineups/live.py). Sheet sides are not centred.

"Next round" = games with the first remaining game's round number dated within SHEET_WINDOW_DAYS of it. (The
2026-12-23 sigma refit counted every game of that round, so a game postponed weeks later, 2025 Opening Round Gold Coast
v Essendon in August, got its actual side: 4 of 2,052 sheet sides. Fixed 2026-12-25.)
"""
import dataclasses
from collections import Counter
from dataclasses import dataclass

import pandas as pd

from ladder.backtest import Checkpoint, MarginLine
from ladder.simulate import Remaining
from lineups.baseline import current_baselines, current_sizes
from lineups.live import EXPECTED, NONE, SHEET, centre_expected
from lineups.model import LineupSettings
from lineups.strength import LINEUP_SIZE, expected_strength, match_strengths, sheet_strength
from lineups.values import value_track
from predictions.build import apply_lineup


SHEET_WINDOW_DAYS = 6   # a round's games fall within a week; a later one was postponed and its sheet wasn't known


def next_round_ids(cp: Checkpoint) -> set[str]:
    """Match ids of the next round's games whose team sheets the checkpoint can use (see the module note)."""
    if not cp.games:
        return set()
    first = cp.games[0]
    return {g.match_id for g in cp.games
            if g.round_number == first.round_number and (g.date - first.date).days <= SHEET_WINDOW_DAYS}


@dataclass(frozen=True)
class LineupInputs:
    values: dict[str, float]                                   # player value as of the checkpoint
    replacement: float
    baselines: dict[str, float]                                # team baseline as of the checkpoint
    sizes: dict[str, float]                                    # team baseline slot weight
    beta: float                                                # Elo points per unit of lineup delta
    sheets: dict[str, dict[str, list[tuple[str, str | None]]]]   # match_id -> team -> [(player_id, position)]
    chances: dict[str, dict[str, float]] | None                # team -> {player_id: chance}; None: no rows at all


def remaining_games(cp: Checkpoint) -> dict[str, int]:
    """Home-and-away games left per club at the checkpoint."""
    count: Counter = Counter()
    for g in cp.games:
        count[g.home_team] += 1
        count[g.away_team] += 1
    return dict(count)


def club_chances(rows: pd.DataFrame, remaining_games: dict[str, int]) -> dict[str, dict[str, float]]:
    """team -> {player_id: expected games remaining / the club's games remaining, clipped to [0, 1]}."""
    out: dict[str, dict[str, float]] = {}
    for team, pid, games in zip(rows["team"], rows["player_id"], rows["expected_games_remaining"]):
        left = remaining_games.get(team, 0)
        if left > 0:
            out.setdefault(team, {})[pid] = min(max(float(games) / left, 0.0), 1.0)
    return out


def _side(game, team: str, next_ids: set[str], inputs: LineupInputs) -> tuple[float | None, str, str]:
    """(adjustment or None, source for centring, count key)."""
    if game.match_id in next_ids:
        players = inputs.sheets.get(game.match_id, {}).get(team)
        if not players:
            return None, NONE, "none_no_sheet"
        strength, source = sheet_strength(inputs.values, players, inputs.replacement), SHEET
    else:
        chances = (inputs.chances or {}).get(team)
        strength = (expected_strength(inputs.values, list(chances.items()), inputs.replacement,
                                      size=inputs.sizes.get(team, LINEUP_SIZE)) if chances else None)
        if strength is None:
            return None, NONE, "none_no_chances"
        source = EXPECTED
    if team not in inputs.baselines:
        return None, NONE, "none_no_baseline"
    return inputs.beta * (strength - inputs.baselines[team]), source, source


def checkpoint_adjustments(cp: Checkpoint, inputs: LineupInputs):
    """Per remaining game (cp.games order): (home, away) lineup adjustment in Elo points, expected sides centred per
    round; plus per-side counts by source/fallback."""
    counts: Counter = Counter()
    if not cp.games:
        return [], counts
    next_ids = next_round_ids(cp)
    sides, rounds = {}, {}
    for i, g in enumerate(cp.games):
        home, hsrc, hkey = _side(g, g.home_team, next_ids, inputs)
        away, asrc, akey = _side(g, g.away_team, next_ids, inputs)
        counts[hkey] += 1
        counts[akey] += 1
        sides[str(i)] = (home, away, hsrc, asrc)
        rounds[str(i)] = (g.season, g.round_number)
    centred = centre_expected(sides, rounds)
    return [centred[str(i)] for i in range(len(cp.games))], counts


def with_lineups(cp: Checkpoint, adjustments, margin: MarginLine) -> Checkpoint:
    """`cp` with each remaining game's win chance and margin from Elo shifted by its lineup adjustments (the live
    tip's rule: the engine's logistic on the shifted gap; the margin line on shifted ratings). A game with no
    adjustment on either side keeps its Remaining exactly. `lineups` = each club's mean adjustment, for the finals."""
    if not len(adjustments) == len(cp.remaining) == len(cp.pres):
        raise ValueError("with_lineups: adjustments, remaining and pres differ in length")
    remaining, sides = [], {}
    for game, (h, a) in zip(cp.remaining, adjustments):
        sides.setdefault(game.home, []).append(h or 0.0)
        sides.setdefault(game.away, []).append(a or 0.0)
    for rem, pre, (h, a) in zip(cp.remaining, cp.pres, adjustments):
        if not (h or 0.0) and not (a or 0.0):
            remaining.append(rem)
            continue
        shifted = apply_lineup(pre, h, a)
        moved = {**pre, "home_rating": pre["home_rating"] + (h or 0.0), "away_rating": pre["away_rating"] + (a or 0.0)}
        remaining.append(Remaining(rem.home, rem.away, float(shifted["expected_home_win_prob"]), float(margin(moved))))
    return dataclasses.replace(cp, remaining=remaining, lineups={t: sum(v) / len(v) for t, v in sides.items()})


def asof_inputs(games: pd.DataFrame, cp: Checkpoint, settings: LineupSettings, replacement: float, beta: float,
                chances: dict[str, dict[str, float]] | None) -> LineupInputs:
    """LineupInputs from `player_matches` rows the checkpoint could see (dated on or before cp.as_of; pre-season:
    earlier seasons), plus the sides that actually played in its next round."""
    seen = games[games["date"] <= cp.as_of] if cp.as_of is not None else games[games["season"] < cp.season]
    if cp.games:      # a remaining game dated the same day as as_of must not leak in
        seen = seen[~seen["match_id"].isin({g.match_id for g in cp.games})]
    seen = seen.reset_index(drop=True)
    if len(seen):
        pre, values = value_track(seen, settings.value, replacement)
        strengths = match_strengths(seen, pre)
        baselines = current_baselines(strengths, settings.baseline_half_life)
        sizes = current_sizes(strengths, settings.baseline_half_life)
    else:
        values, baselines, sizes = {}, {}, {}
    sheets: dict[str, dict[str, list[tuple[str, str | None]]]] = {}
    if cp.games:
        played = games[games["match_id"].isin(next_round_ids(cp))]
        for (mid, team), group in played.groupby(["match_id", "team"], sort=False):
            sheets.setdefault(mid, {})[team] = list(zip(group["player_id"], group["position"]))
    return LineupInputs(values=values, replacement=replacement, baselines=baselines, sizes=sizes, beta=beta,
                        sheets=sheets, chances=chances)
