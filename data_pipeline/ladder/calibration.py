"""Strength-offset calibration for the ladder projection, produced by data_pipeline/calibrate_ladder.py.

sigma(f) = SIGMA0 * f ** SIGMA_K Elo points, where f is the share of the season's home-and-away games still to play.
MARGIN_SLOPE: margin points per Elo point (the live margin model's elo_diff coefficient).

Provenance (data_pipeline/calibrate_ladder.py, 2026-12-10):
- Backtest: the ladder projected at every round checkpoint of 2010-2026 (not 2016, 2020) from what the model knew
  then (STAGE_A_CONFIG Elo, Elo-baseline margin trained on 2010-2021), scored on finals and top-4 log loss.
  A checkpoint is the ladder as it stood when the next round began (postponed games stay in the games to play).
- Fitted on 2010-2021: sigma0 110, k 0 (flat; K_GRID includes 0 since the first fit sat on its 0.25 edge).
  Holdout 2022-2026: loss 0.3341 vs 0.3681 fixed-strength (ADOPT). Pre-season top five, projected top 10 83% vs 84%
  actual (holdout); 86% vs 87% over all seasons.
- These values: refitted on 2010-2026 (110, 0): the same flat offset all season; its effect on the ladder fades
  naturally as fewer games remain. MARGIN_SLOPE: the live Elo-baseline margin model's elo_diff coefficient.
"""

SIGMA0 = 110.0
SIGMA_K = 0.0
MARGIN_SLOPE = 0.12844


def share_remaining(played: int, remaining: int) -> float:
    """Share of the season's home-and-away games still to play: 1.0 before round 1, 0.0 when done (or empty)."""
    total = played + remaining
    return remaining / total if total else 0.0


def stage_sigma(f: float, sigma0: float, k: float) -> float:
    """Offset size (Elo points) with a share `f` of the season left."""
    return sigma0 * f ** k
