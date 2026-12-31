"""Pass marks for the league level and half-weight low-minutes games (spec 2026-12-30-fantasy-projection-level, parts 1
and 3). Frames: one row per player x as-of point with 3+ games left, `actual` = his rest-of-season average. Pure."""
import numpy as np
import pandas as pd

from fantasy_projection.between import clustered_diff

TOP_N, TOP_LIMIT = 20, 1.0


def _top_over(frame: pd.DataFrame, column: str) -> float:
    """Mean over seasons of how far each pre-season top 20 by `column` was over-projected."""
    pre = frame[frame["after_round"] < 0]
    return float(np.mean([(t[column] - t["actual"]).mean()
                          for _, g in pre.groupby("season") for t in [g.nlargest(TOP_N, column)]]))


def _score(frame: pd.DataFrame, rows, base, cand) -> dict:
    f = frame[rows]
    diff, se = clustered_diff(np.asarray(cand)[rows], np.asarray(base)[rows], f["actual"], f["player_id"])
    return {"rows": int(len(f)), "base_mae": float(np.abs(np.asarray(base)[rows] - f["actual"]).mean()),
            "base_bias": float((np.asarray(base)[rows] - f["actual"]).mean()),
            "bias": float((np.asarray(cand)[rows] - f["actual"]).mean()), "diff": diff, "se": se}


def gate_level(frame: pd.DataFrame) -> dict:
    """`base` against `level`: no more than 1 SE worse, pre-season and in-season; the pre-season top 20 over-projected
    by no more than 1 point beyond now."""
    pre = (frame["after_round"] < 0).to_numpy()
    out = {"pre_season": _score(frame, pre, frame["base"], frame["level"]),
           "in_season": _score(frame, ~pre, frame["base"], frame["level"]),
           "top": {"base": _top_over(frame, "base"), "level": _top_over(frame, "level")}}
    out["checks"] = {k: bool(out[k]["diff"] <= out[k]["se"]) for k in ("pre_season", "in_season")}
    out["checks"]["top"] = bool(out["top"]["level"] - out["top"]["base"] <= TOP_LIMIT)
    out["passed"] = all(out["checks"].values())
    return out


def gate_low_minutes(frame: pd.DataFrame, base, cand) -> dict:
    """Players with a low-minutes game in their last 5: the average miss must not be larger."""
    out = _score(frame, frame["low_recent"].to_numpy(bool), base, cand)
    return {**out, "passed": bool(out["diff"] <= 0)}
