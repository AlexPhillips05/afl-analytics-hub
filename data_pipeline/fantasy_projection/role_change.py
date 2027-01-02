"""Whether a player's role changed since his last played game, when his next-game projection should differ from his
season projection (spec 2027-01-02-fantasy-in-season-projections, part 2). Pure.

Reads build_features() rows: player_id, game_key, date, played, position, hitout_share, weights_known, ho_supply. For an
upcoming game, pass his history and the upcoming rows together (features of fantasy.load.combine) and read the upcoming
ones; the roster needs `named_weight` (fantasy/roster.py), or no ruck change is ever seen."""
import numpy as np
import pandas as pd

from fantasy.absences import ruckman_rows
from fantasy.load import LINES, position_group

RUCK_MOVE = 0.25              # a ruckman's side has this much more or less ruck work covered than last time
SKIP = ("role", "ruck")       # reasons that keep a next-game projection away from the season projection


def _ordered(features: pd.DataFrame) -> pd.DataFrame:
    return features.sort_values(["date", "game_key"], kind="stable")


def _last_played(values: pd.Series, f: pd.DataFrame) -> pd.Series:
    """Per row of the ordered `f`, the latest value (not missing) from the player's earlier played games."""
    return values.where(f["played"].astype(bool)).groupby(f["player_id"]).transform(lambda s: s.ffill().shift(1))


def line_changes(features: pd.DataFrame) -> pd.Series:
    """ "role": named in another line than the last one he was named in on the field; "bench": named on the bench (or
    nowhere); else "none"."""
    f = _ordered(features)
    line = f["position"].map(position_group)
    field = line.where(line.isin(LINES))
    before = _last_played(field, f)
    out = np.where(field.isna(), "bench", np.where(before.notna() & (field != before), "role", "none"))
    return pd.Series(out, index=f.index).reindex(features.index)


def ruck_changes(features: pd.DataFrame) -> pd.Series:
    """A ruckman whose team-mates' share of the ruck work (ho_supply) moved by RUCK_MOVE or more since his last played
    game: another ruckman has come in or gone out."""
    f = _ordered(features)
    moved = (f["ho_supply"] - _last_played(f["ho_supply"], f)).abs() >= RUCK_MOVE - 1e-9      # 1.0 to 0.75 counts
    return (moved & ruckman_rows(f)).reindex(features.index)


def reasons(features: pd.DataFrame) -> pd.Series:
    """ "role", else "ruck", else "bench", else "none", on the index of `features`."""
    line = line_changes(features)
    return line.mask((line != "role") & ruck_changes(features), "ruck")
