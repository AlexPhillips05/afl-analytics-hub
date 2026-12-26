"""Tipping metrics, with the same definitions as data_pipeline/elo/evaluation.py (restated: the API doesn't import
the pipeline)."""
import math


def tip_correct(p_home: float, home_score: int, away_score: int) -> bool:
    """Tip home when p_home >= 0.5. Draws count as correct (Squiggle convention)."""
    if home_score == away_score:
        return True
    return (p_home >= 0.5) == (home_score > away_score)


def match_bits(p_home: float, home_score: int, away_score: int) -> float:
    """Monash bits: 1 + log2(probability given to the actual result)."""
    if home_score == away_score:
        return 1 + 0.5 * math.log2(p_home * (1 - p_home))
    if home_score > away_score:
        return 1 + math.log2(p_home)
    return 1 + math.log2(1 - p_home)


def summarise(games: list[tuple[float, float | None, int, int]]) -> dict:
    """games: (home_win_prob, pred_home_margin, home_score, away_score). Empty -> zero games and null metrics.
    MAE counts the games with a predicted margin (ours always have one; a market tip may not)."""
    n = len(games)
    if n == 0:
        return {"games": 0, "tips_correct": 0, "tip_accuracy": None, "bits_per_game": None, "mae": None}
    correct = sum(tip_correct(p, h, a) for p, _, h, a in games)
    errors = [abs(m - (h - a)) for _, m, h, a in games if m is not None]
    return {
        "games": n,
        "tips_correct": correct,
        "tip_accuracy": correct / n,
        "bits_per_game": sum(match_bits(p, h, a) for p, _, h, a in games) / n,
        "mae": sum(errors) / len(errors) if errors else None,
    }
