"""Each player's form score and chance of playing, from the games played so far. Pure.

A game score is a player's Plackett–Luce score in that game: log p3 from the stored estimates, centred on the game's
mean so that scores compare across games (the per-game constant cancels in a draw)."""
import numpy as np
import pandas as pd

MISSED_OUT = 3          # missing the club's last this-many games means out (injured or dropped)
P3_FLOOR = 1e-300       # log of a p3 that underflowed to 0


def recency_weights(n: int, half_life: float) -> np.ndarray:
    """Weights for n games in chronological order: the latest weighs 1, halving every `half_life` games back."""
    return 0.5 ** (np.arange(n - 1, -1, -1) / half_life)


def centred_scores(estimates: pd.DataFrame) -> pd.DataFrame:
    """`estimates` plus `score`: log p3 minus the game's mean log p3."""
    out = estimates.copy()
    log_p3 = pd.Series(np.log(np.maximum(out["p3"].to_numpy(dtype=float), P3_FLOOR)), index=out.index)
    out["score"] = log_p3 - log_p3.groupby(out["match_id"]).transform("mean")
    return out


def season_form(appearances: pd.DataFrame, estimates: pd.DataFrame, half_life: float) -> pd.DataFrame:
    """Per player (index player_id): `avg`, the recency-weighted mean centred score over their estimated games, and
    `weight`, the sum of those weights."""
    dates = appearances[["match_id", "date"]].drop_duplicates("match_id")
    scored = centred_scores(estimates).merge(dates, on="match_id", how="left")
    scored = scored.sort_values(["player_id", "date", "match_id"])
    rows = []
    for pid, g in scored.groupby("player_id", sort=True):
        w = recency_weights(len(g), half_life)
        rows.append((pid, float(w @ g["score"].to_numpy()) / float(w.sum()), float(w.sum())))
    return pd.DataFrame(rows, columns=["player_id", "avg", "weight"]).set_index("player_id")


def form_scores(players, current: pd.DataFrame, prior: pd.Series, shrink: float, no_history: float) -> pd.Series:
    """form = (weight * avg + shrink * prior) / (weight + shrink) per player. The prior is last season's avg, or
    `no_history` for a player without one."""
    index = pd.Index(players, name="player_id")
    pr = prior.reindex(index).fillna(no_history)
    cur = current.reindex(index)
    w = cur["weight"].fillna(0.0)
    avg = cur["avg"].fillna(0.0)
    return (w * avg + shrink * pr) / (w + shrink)


def play_chances(appearances: pd.DataFrame, half_life: float, missed_out: int = MISSED_OUT) -> pd.DataFrame:
    """team, player_id, chance: each player's recency-weighted share of their club's games, or 0 when they missed
    the club's last `missed_out` games."""
    rows = []
    for team, g in appearances.groupby("team", sort=True):
        games = (g[["match_id", "date"]].drop_duplicates("match_id").sort_values(["date", "match_id"])["match_id"]
                 .tolist())
        position = {m: i for i, m in enumerate(games)}
        w = recency_weights(len(games), half_life)
        recent = set(games[-missed_out:])
        for pid, pg in g.groupby("player_id", sort=True):
            played = np.zeros(len(games))
            played[[position[m] for m in pg["match_id"]]] = 1.0
            chance = float(w @ played / w.sum()) if recent & set(pg["match_id"]) else 0.0
            rows.append((team, pid, chance))
    return pd.DataFrame(rows, columns=["team", "player_id", "chance"])
