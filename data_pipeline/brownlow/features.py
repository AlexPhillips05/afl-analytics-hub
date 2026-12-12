"""Brownlow model features: one row per player per game, every stat expressed relative to that game. Pure."""
import numpy as np
import pandas as pd

# Counting stats z-scored within each game (always in the model).
GAME_STATS = (
    "disposals", "kicks", "handballs", "contested_possessions", "clearances", "goals", "behinds", "goal_assists",
    "score_involvements", "tackles", "marks", "contested_marks", "intercepts", "intercept_marks", "spoils", "hitouts",
    "metres_gained",
)
COMPOSITES = ("rating_points", "fantasy_points")
MARGIN_CAP = 60
POSITION_GROUPS = {
    **dict.fromkeys(("BPL", "BPR", "FB", "CHB", "HBFL", "HBFR"), "back"),
    **dict.fromkeys(("C", "WL", "WR", "R", "RR"), "mid"),
    **dict.fromkeys(("FPL", "FPR", "FF", "CHF", "HFFL", "HFFR"), "forward"),
    "RK": "ruck",
}  # anything else (INT, SUB, EMERG, missing) is the interchange reference group

CORE = [
    *(f"z_{s}" for s in GAME_STATS), *(f"cv_{k}" for k in range(1, 11)), "won", "drew", "margin", "time_on_ground",
]
# Tested in this order; each kept only if it improves cross-validated log-likelihood (train_brownlow.py).
CANDIDATE_GROUPS: dict[str, list[str]] = {
    "composites": [*(f"z_{c}" for c in COMPOSITES), *(f"rank_{c}" for c in COMPOSITES)],
    "role": ["centre_clearance_share"],
    "position": ["pos_back", "pos_mid", "pos_forward", "pos_ruck"],
    "reputation": ["prev_season_votes_pg", "career_votes_pg"],
    "captain": ["captain"],
}
KEY_COLUMNS = ["match_id", "season", "round_number", "is_final", "team", "player_id", "given_name", "surname",
               "coaches_votes", "brownlow_votes"]


def _within_game_z(values: pd.Series, game: pd.Series) -> pd.Series:
    """z-score across the game's players. A player's null counts as 0; a stat null or constant across the game -> 0."""
    all_null = values.isna().groupby(game).transform("all")
    x = values.astype(float).fillna(0.0)
    grouped = x.groupby(game)
    mean, std = grouped.transform("mean"), grouped.transform("std", ddof=0)
    z = ((x - mean) / std.where(std > 0)).fillna(0.0)
    return z.where(~all_null, 0.0)


def _reputation(frame: pd.DataFrame) -> pd.DataFrame:
    """Brownlow votes per game last season and over all earlier seasons, from counted home-and-away games only.

    Only seasons in player_matches count (from 2012, the AFL API window), so "career" is career since 2012, not a whole
    career: a player's history is 0 seasons in 2012, 1 in 2013, and so on."""
    counted = frame[~frame["is_final"] & frame["brownlow_votes"].notna()]
    per = (counted.groupby(["player_id", "season"])["brownlow_votes"].agg(votes="sum", games="count")
           .reset_index().sort_values(["player_id", "season"]))
    per["votes"] = per["votes"].astype(float)
    out = frame[["player_id", "season"]].copy()
    prev = per.assign(season=per["season"] + 1)
    prev["prev_season_votes_pg"] = prev["votes"] / prev["games"]
    out = out.merge(prev[["player_id", "season", "prev_season_votes_pg"]], on=["player_id", "season"], how="left")
    # Career: every counted season strictly before `season`.
    seasons = frame[["player_id", "season"]].drop_duplicates()
    joined = seasons.merge(per.rename(columns={"season": "counted_season"}), on="player_id", how="left")
    joined = joined[joined["counted_season"] < joined["season"]]
    career = joined.groupby(["player_id", "season"]).agg(v=("votes", "sum"), g=("games", "sum")).reset_index()
    career["career_votes_pg"] = career["v"] / career["g"]
    out = out.merge(career[["player_id", "season", "career_votes_pg"]], on=["player_id", "season"], how="left")
    return out[["prev_season_votes_pg", "career_votes_pg"]].fillna(0.0).set_index(frame.index)


def build_features(frame: pd.DataFrame) -> pd.DataFrame:
    """KEY_COLUMNS + CORE + every candidate group's columns, index-aligned with `frame` (rows grouped by match)."""
    game = frame["match_id"]
    out = frame[KEY_COLUMNS].copy()
    for stat in (*GAME_STATS, *COMPOSITES):
        out[f"z_{stat}"] = _within_game_z(frame[stat], game)
    for stat in COMPOSITES:
        rank = frame[stat].astype(float).fillna(0.0).groupby(game).rank(ascending=False, method="min")
        out[f"rank_{stat}"] = np.log(rank)
    coaches = frame["coaches_votes"].fillna(0).astype(int)
    for k in range(1, 11):
        out[f"cv_{k}"] = (coaches == k).astype(float)
    diff = (frame["team_score"] - frame["opp_score"]).astype(float)
    out["won"] = (diff > 0).astype(float)
    out["drew"] = (diff == 0).astype(float)
    out["margin"] = diff.clip(-MARGIN_CAP, MARGIN_CAP) / MARGIN_CAP
    out["time_on_ground"] = frame["time_on_ground"].astype(float).fillna(0.0) / 100
    centre = frame["centre_clearances"].astype(float).fillna(0.0)
    team_centre = centre.groupby([game, frame["team"]]).transform("sum")
    out["centre_clearance_share"] = (centre / team_centre.where(team_centre > 0)).fillna(0.0)
    group = frame["position"].map(POSITION_GROUPS)
    for name in ("back", "mid", "forward", "ruck"):
        out[f"pos_{name}"] = (group == name).astype(float)
    out[["prev_season_votes_pg", "career_votes_pg"]] = _reputation(frame)
    out["captain"] = frame["captain"].fillna(False).astype(float)
    return out


def model_rows(features: pd.DataFrame) -> pd.Series:
    """Rows the model can score: home-and-away games whose coaches votes are in."""
    return ~features["is_final"] & features["coaches_votes"].notna()


def training_rows(features: pd.DataFrame) -> pd.Series:
    """Rows the model can learn from: model_rows of counted seasons (Brownlow votes known)."""
    return model_rows(features) & features["brownlow_votes"].notna()
