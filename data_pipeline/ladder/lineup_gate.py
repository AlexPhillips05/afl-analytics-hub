"""Leave-one-season-out sigma fits and the paired, club-season-clustered gate for the lineup sigma refit. Pure."""
import math
from collections import defaultdict
from dataclasses import dataclass

from ladder.fitting import CurveFit, ScoreRow, fit_curve, log_loss
from ladder.simulate import Projection


def loso_fits(rows: dict[int, list[ScoreRow]]) -> dict[int, CurveFit]:
    """Each season's (sigma0, k), fitted on every other season's checkpoints."""
    return {s: fit_curve([r for other, rs in rows.items() if other != s for r in rs]) for s in rows}


@dataclass(frozen=True)
class LossRow:
    season: int
    team: str
    after_round: int | None
    kind: str          # "finals" or "top4"
    loss: float


def club_loss_rows(season: int, after_round: int | None, projections: list[Projection], places: dict[str, int],
                   finals_spots: int) -> list[LossRow]:
    out = []
    for p in projections:
        place = places[p.team]
        out.append(LossRow(season, p.team, after_round, "finals", log_loss(p.finals, place < finals_spots)))
        out.append(LossRow(season, p.team, after_round, "top4", log_loss(p.top4, place < 4)))
    return out


def paired_test(a: list[LossRow], b: list[LossRow]) -> dict:
    """Mean of b − a over matching rows, its cluster-robust standard error (clusters = club-season), and z. With G
    clusters and per-cluster sums S_g of (d − diff), se = sqrt(G / (G − 1) · Σ S_g²) / n (the project's convention,
    as trends/model.py clustered_diff). With fewer than 2 clusters se and z are nan, so a gate `z <= -2` can't pass."""
    key = lambda r: (r.season, r.team, r.after_round, r.kind)   # noqa: E731
    left = {key(r): r.loss for r in a}
    right = {key(r): r.loss for r in b}
    if left.keys() != right.keys():
        raise ValueError("paired_test: the two arms do not cover the same rows")
    n = len(left)
    diffs = {k: right[k] - left[k] for k in left}
    diff = sum(diffs.values()) / n
    clusters: dict[tuple[int, str], float] = defaultdict(float)
    for k, d in diffs.items():
        clusters[(k[0], k[1])] += d - diff
    g = len(clusters)
    se = math.sqrt(g / (g - 1) * sum(v * v for v in clusters.values())) / n if g >= 2 else float("nan")
    return {"mean_a": sum(left.values()) / n, "mean_b": sum(right.values()) / n, "diff": diff, "se": se,
            "z": diff / se if g >= 2 and se > 0 else (0.0 if g >= 2 else float("nan")), "rows": n, "clusters": len(clusters)}
