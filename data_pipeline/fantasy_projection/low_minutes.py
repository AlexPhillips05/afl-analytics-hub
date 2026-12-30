"""Low-minutes games: under half a player's usual time on ground, nearly always an injury during the game. The season
projection can count them at half weight (season.projection_inputs). Tested on 2018-2026 and not adopted (2026-12-30
spec): these players' average miss grew by 0.13 points, so they count in full. Pure."""
import pandas as pd

USUAL_GAMES = 10       # usual time on ground = median of his previous this-many games
MIN_GAMES = 4          # ... with at least this many
MIN_USUAL = 60.0       # players who usually play less than this are left alone
SHARE = 0.5            # under this share of his usual = a low-minutes game
RECENT = 5


def _ordered(history: pd.DataFrame) -> pd.DataFrame:
    return history.sort_values(["date", "game_key"], kind="stable")


def low_minutes_games(history: pd.DataFrame) -> pd.Series:
    """Per played row: a low-minutes game, judged on the player's earlier games only. Never a named substitute."""
    h = _ordered(history)
    usual = h.groupby("player_id", sort=False)["time_on_ground"].transform(
        lambda s: s.shift(1).rolling(USUAL_GAMES, min_periods=MIN_GAMES).median())
    low = (usual >= MIN_USUAL) & (h["time_on_ground"] < SHARE * usual) & (h["position"] != "SUB")
    return low.reindex(history.index)


def recent_low_minutes(history: pd.DataFrame, flags: pd.Series, last: int = RECENT) -> set[str]:
    """Players with a low-minutes game among their last `last` games."""
    recent = _ordered(history).groupby("player_id", sort=False).tail(last)
    return set(recent.loc[flags.reindex(recent.index).to_numpy(bool), "player_id"])
