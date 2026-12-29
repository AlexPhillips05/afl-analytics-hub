"""The fantasy model's player-game frame: one row per player per game, played (with stats) or upcoming (without).
Pure: no database access."""
import numpy as np
import pandas as pd

from fantasy.scoring import STATS

# Named positions on the team sheet.
BACK = frozenset({"FB", "BPL", "BPR", "CHB", "HBFL", "HBFR"})
MID = frozenset({"C", "WL", "WR", "R", "RR"})
RUCK = frozenset({"RK"})
FORWARD = frozenset({"FF", "FPL", "FPR", "CHF", "HFFL", "HFFR"})
BENCH = frozenset({"INT", "SUB"})
EMERGENCY = frozenset({"EMERG"})
LINES = ("back", "mid", "ruck", "forward")
_GROUPS = (("back", BACK), ("mid", MID), ("ruck", RUCK), ("forward", FORWARD), ("bench", BENCH),
           ("emergency", EMERGENCY))

UPCOMING_COLUMNS = ("game_key", "season", "round_number", "is_final", "date", "team", "opponent", "is_home",
                    "player_id", "position", "team_win_prob")
TARGET_COLUMNS = ("time_on_ground", *STATS, "kick_ins", "centre_bounce_attendances", "clearances",
                  "fantasy_points")
GAME_COLUMNS = (*UPCOMING_COLUMNS, "played", *TARGET_COLUMNS)


def position_group(position) -> str | None:
    if not isinstance(position, str):
        return None
    for name, members in _GROUPS:
        if position in members:
            return name
    return None


def bench_era(season: int) -> int:
    """0: 22 players (to 2020); 1: 23 with a substitute (2021-2025); 2: five interchange, no sub (2026 on)."""
    return 0 if season <= 2020 else (1 if season <= 2025 else 2)


def quarter_factor(season: int) -> float:
    """Game length relative to normal: 2020 had 16-minute quarters."""
    return 0.8 if season == 2020 else 1.0


def games_frame(player_matches: pd.DataFrame, home_win_prob: dict[str, float]) -> pd.DataFrame:
    """read_player_matches() rows -> GAME_COLUMNS. game_key = match id; team_win_prob from the home team's pre-game
    win probability (NaN when the match isn't in `home_win_prob`)."""
    pm = player_matches.reset_index(drop=True)
    is_home = pm["is_home"].astype(bool)
    home = pm.loc[is_home].drop_duplicates("match_id").set_index("match_id")["team"]
    away = pm.loc[~is_home].drop_duplicates("match_id").set_index("match_id")["team"]
    p = pm["match_id"].map(home_win_prob).astype(float)
    out = pd.DataFrame({
        "game_key": pm["match_id"], "season": pm["season"].astype(int), "round_number": pm["round_number"],
        "is_final": pm["is_final"].astype(bool), "date": pd.to_datetime(pm["date"]), "team": pm["team"],
        "opponent": np.where(is_home, pm["match_id"].map(away), pm["match_id"].map(home)), "is_home": is_home,
        "player_id": pm["player_id"], "position": pm["position"],
        "team_win_prob": np.where(is_home, p, 1 - p), "played": True,
    })
    for col in TARGET_COLUMNS:
        out[col] = pm[col].astype(float)
    return out[list(GAME_COLUMNS)]


def upcoming_frame(roster: pd.DataFrame) -> pd.DataFrame:
    """Roster rows (UPCOMING_COLUMNS plus any extra columns, e.g. status) as unplayed games with no stats."""
    out = roster.copy()
    out["date"] = pd.to_datetime(out["date"])
    out["played"] = False
    for col in TARGET_COLUMNS:
        out[col] = np.nan
    return out


def combine(history: pd.DataFrame, upcoming: pd.DataFrame) -> pd.DataFrame:
    return pd.concat([history, upcoming], ignore_index=True)
