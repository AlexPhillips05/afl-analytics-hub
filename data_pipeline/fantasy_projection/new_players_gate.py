"""The new-player model's pass marks (spec 2027-01-01-fantasy-classic-foundation, Part A). Pure."""
import pandas as pd

from fantasy_projection.between import clustered_diff
from fantasy_projection.new_players import MAX_GAMES

MIN_GAIN = 0.01          # of the error without the group: a smaller gain isn't worth another source


def compare(rows: pd.DataFrame) -> dict:
    """`old` and `new` projections against `actual`: MAE, the paired difference, its SE clustered by player, biases."""
    if rows.empty:
        return {"rows": 0, "old_mae": None, "diff": 0.0, "se": 0.0, "old_bias": None, "new_bias": None}
    diff, se = clustered_diff(rows["new"].to_numpy(), rows["old"].to_numpy(), rows["actual"], rows["player_id"])
    return {"rows": len(rows), "old_mae": float((rows["old"] - rows["actual"]).abs().mean()),
            "diff": diff, "se": se, "old_bias": float((rows["old"] - rows["actual"]).mean()),
            "new_bias": float((rows["new"] - rows["actual"]).mean())}


def gate(averages: pd.DataFrame, games: pd.DataFrame) -> dict:
    """Both frames: player_id, after_round, prior (AFL games before the season), old, new, actual. `averages`: players
    with 3+ games left; `games`: games left, every listed player.

    Passes when, for new players pre-season, the average or the games are better by 2 SE and by MIN_GAIN, and the
    other is no more than 1 SE worse; pre-season games over every player are no more than 1 SE worse; and in-season
    neither is."""
    new_a, new_g = averages[averages["prior"] <= MAX_GAMES], games[games["prior"] <= MAX_GAMES]
    pre = lambda f: f[f["after_round"] < 0]
    later = lambda f: f[f["after_round"] >= 0]
    out = {"average": compare(pre(new_a)), "games": compare(pre(new_g)), "games_everyone": compare(pre(games)),
           "average_in_season": compare(later(new_a)), "games_in_season": compare(later(new_g))}
    better = lambda c: c["diff"] < -2 * c["se"] and c["diff"] <= -MIN_GAIN * c["old_mae"]
    level = lambda c: c["diff"] <= c["se"]
    a, g = out["average"], out["games"]
    out["checks"] = {"better": bool((better(a) and level(g)) or (better(g) and level(a))),
                     **{k: bool(level(out[k]))
                       for k in ("games_everyone", "average_in_season", "games_in_season")}}
    out["passed"] = all(out["checks"].values())
    return out
