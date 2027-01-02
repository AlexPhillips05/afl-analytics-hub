"""The in-season step's choice and pass marks (spec 2027-01-02-fantasy-in-season-projections, parts 1 to 3). Pure."""
import numpy as np
import pandas as pd

from fantasy_projection.in_season import InSeason
from fantasy_projection.new_players import MAX_GAMES
from fantasy_projection.new_players_gate import compare

TIE = 0.005                       # points of MAE: closer than this, the smaller share
STAGES = {"rounds_0_3": (0, 3), "rounds_4_9": (4, 9), "round_10_on": (10, 99)}
TOP = 50
SEASONS_BETTER = 4
EARLY_NEXT, STARS = (2, 6), 90.0    # Rounds 0 and 1 count overall only: hardly anyone has a game behind him
COVERAGE = (0.78, 0.82)
GAP_ROUNDS = (2, 4, 7, 11, 16, 21)           # the games straight after Rounds 1, 3, 6, 10, 15 and 20
BIG, HUGE = 5.0, 10.0


def pick(scores: dict[InSeason, float]) -> InSeason:
    """The lowest error; among those within TIE of it the smallest share, then the lowest error."""
    best = min(scores.values())
    close = [s for s, e in scores.items() if e <= best + TIE]
    return min(close, key=lambda s: (s.share, scores[s]))


def _level(c: dict) -> bool:
    return c["diff"] <= c["se"]


def _better(c: dict) -> bool:
    return c["diff"] < -2 * c["se"]


def in_top(rows: pd.DataFrame) -> pd.Series:
    """The TOP highest projections (`old`) at each as-of point. Flag them before leaving any player out."""
    return rows.groupby(["season", "after_round"])["old"].rank(ascending=False, method="first") <= TOP


def season_gate(rows: pd.DataFrame) -> dict:
    """In-season rows (3+ games left): player_id, season, after_round, prior (AFL games before the season), top
    (in_top() over every player at that point), old, new, actual. The spec's five pass marks for season averages."""
    stages = {name: compare(rows[rows["after_round"].between(*span)]) for name, span in STAGES.items()}
    per_season = {int(s): compare(g) for s, g in rows.groupby("season")}
    out = {"all": compare(rows), "stages": stages, "top": compare(rows[rows["top"]]),
           "new_players": compare(rows[rows["prior"] <= MAX_GAMES]), "per_season": per_season}
    out["checks"] = {
        "better": _better(out["all"]), "stages": all(_level(c) for c in stages.values()), "top": _level(out["top"]),
        "new_players": _level(out["new_players"]),
        "seasons": sum(c["diff"] < 0 for c in per_season.values()) >= SEASONS_BETTER}
    out["checks"] = {k: bool(v) for k, v in out["checks"].items()}
    out["passed"] = all(out["checks"].values())
    return out


def next_gate(rows: pd.DataFrame, coverage: float) -> dict:
    """Next-game rows: player_id, season, round_number, old, new, actual; `coverage`: the share of scores inside the
    ranges around `new`."""
    early, later = rows["round_number"].between(*EARLY_NEXT), rows["round_number"] > EARLY_NEXT[1]
    out = {"all": compare(rows), "early": compare(rows[early]), "later": compare(rows[later]),
           "stars": compare(rows[rows["old"] >= STARS]), "coverage": float(coverage),
           "per_season": {int(s): compare(g) for s, g in rows.groupby("season")}}
    out["checks"] = {"better": bool(_better(out["all"])),
                     **{k: bool(_level(out[k])) for k in ("early", "later", "stars")},
                     "coverage": COVERAGE[0] <= coverage <= COVERAGE[1]}
    out["passed"] = all(out["checks"].values())
    return out


def gaps(rows: pd.DataFrame, rounds=GAP_ROUNDS) -> list[dict]:
    """How far a next-game projection (`next`) is from the season projection (`season_avg`) by round, and when they are
    BIG apart which was closer to his next score (`actual`) and the mean of his next five (`next_five`), by `reason`."""
    out = []
    for r in rounds:
        g = rows[rows["round_number"] == r].dropna(subset=["next", "season_avg"])
        if g.empty:
            continue
        gap = (g["next"] - g["season_avg"]).abs()
        apart = g[gap >= BIG]

        def closer(f, target):
            f = f.dropna(subset=[target])
            if f.empty:
                return None
            return float(((f["season_avg"] - f[target]).abs() < (f["next"] - f[target]).abs()).mean())
        out.append({"round": int(r), "players": len(g), "mean_gap": float(gap.mean()),
                    "five_plus": float((gap >= BIG).mean()), "ten_plus": float((gap >= HUGE).mean()),
                    "by_reason": {str(k): {"players": len(f), "season_closer_next": closer(f, "actual"),
                                           "season_closer_five": closer(f, "next_five")}
                                  for k, f in apart.groupby("reason")}})
    return out
