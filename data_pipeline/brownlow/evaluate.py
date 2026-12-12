"""Scoring Brownlow vote estimates: per-game log-probability, 3-vote hit rate and season-total accuracy. Pure."""
import numpy as np
import pandas as pd

# A challenger must beat the incumbent in CV by at least this many standard errors of the per-game paired difference
# in log-probability (as in layer2/evaluate.py).
MIN_Z = 2.0
TOP_N_MAE = 20
TOP_N_OVERLAP = 10


def game_codes(match_ids: pd.Series) -> np.ndarray:
    """Integer game id per row (rows must already be grouped by match)."""
    return pd.factorize(match_ids)[0]


def probability_frame(features: pd.DataFrame, probs: np.ndarray) -> pd.DataFrame:
    """Keys + p3, p2, p1 and expected votes (3·p3 + 2·p2 + p1) per row."""
    out = features[["match_id", "season", "team", "player_id", "given_name", "surname", "brownlow_votes"]].copy()
    out[["p3", "p2", "p1"]] = probs
    out["expected_votes"] = probs @ np.array([3.0, 2.0, 1.0])
    return out


def coaches_order_probs(features: pd.DataFrame, rating: pd.Series) -> np.ndarray:
    """Benchmark: votes in coaches-votes order (ties by AFL Player Rating points), as 0/1 'probabilities'."""
    order = pd.DataFrame({"game": features["match_id"].to_numpy(), "cv": features["coaches_votes"].fillna(0).to_numpy(),
                          "rating": rating.fillna(0).to_numpy()})
    order["place"] = order.sort_values(["cv", "rating"], ascending=False).groupby("game", sort=False).cumcount()
    probs = np.zeros((len(order), 3))
    for k in range(3):
        probs[order["place"].to_numpy() == k, k] = 1.0
    return probs


def three_vote_hit_rate(pf: pd.DataFrame) -> float:
    """Share of games where the player with the highest P(3) got the 3 votes."""
    top = pf.loc[pf.groupby("match_id", sort=False)["p3"].idxmax()]
    return float((top["brownlow_votes"] == 3).mean())


def top3_exact_rate(pf: pd.DataFrame) -> float:
    """Share of games where the three highest expected-vote players are exactly the three vote-getters."""
    hits = []
    for _, game in pf.groupby("match_id", sort=False):
        predicted = set(game.nlargest(3, "expected_votes")["player_id"])
        hits.append(predicted == set(game.loc[game["brownlow_votes"] > 0, "player_id"]))
    return float(np.mean(hits))


def season_totals(pf: pd.DataFrame) -> pd.DataFrame:
    """Per season and player: expected and actual vote totals."""
    return (pf.groupby(["season", "player_id", "given_name", "surname"], as_index=False)
            .agg(expected=("expected_votes", "sum"), actual=("brownlow_votes", "sum")))


def season_summary(totals: pd.DataFrame) -> dict:
    """For one season's totals: MAE over the actual top 20, actual top 10 found in the predicted top 10, and the
    predicted rank of the actual leader (the best rank when leaders tie)."""
    by_actual = totals.sort_values(["actual", "expected"], ascending=False)
    by_expected = totals.sort_values("expected", ascending=False).reset_index(drop=True)
    top = by_actual.head(TOP_N_MAE)
    leaders = set(totals.loc[totals["actual"] == totals["actual"].max(), "player_id"])
    predicted_rank = {pid: i + 1 for i, pid in enumerate(by_expected["player_id"])}
    return {
        "top20_mae": float((top["expected"] - top["actual"]).abs().mean()),
        "top10_overlap": len(set(by_actual.head(TOP_N_OVERLAP)["player_id"])
                             & set(by_expected.head(TOP_N_OVERLAP)["player_id"])),
        "winner_predicted_rank": min(predicted_rank[p] for p in leaders),
    }


def paired_diff(challenger: np.ndarray, incumbent: np.ndarray) -> tuple[float, float]:
    """Mean and standard error of per-game log-probability differences (positive = challenger better)."""
    diff = np.asarray(challenger) - np.asarray(incumbent)
    return float(diff.mean()), float(diff.std(ddof=1) / np.sqrt(len(diff)))


def beats(challenger: np.ndarray, incumbent: np.ndarray, min_z: float = MIN_Z) -> bool:
    mean, se = paired_diff(challenger, incumbent)
    return mean > min_z * se
