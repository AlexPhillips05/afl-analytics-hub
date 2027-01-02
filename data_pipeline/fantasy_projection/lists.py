"""Club lists and AFL Fantasy positions from the raw fetches. Pure."""
import numpy as np
import pandas as pd

from fantasy.load import position_group

POSITIONS = ("DEF", "MID", "RUC", "FWD")
SQUAD_TEAMS = {"Western Bulldogs": "Footscray"}   # fitzRoy team argument -> teams.name (the others are the same)
LINE_POSITION = {"back": "DEF", "mid": "MID", "ruck": "RUC", "forward": "FWD"}
AFL_POSITION = {"KEY_DEFENDER": "DEF", "MEDIUM_DEFENDER": "DEF", "MIDFIELDER": "MID", "MIDFIELDER_FORWARD": "MID",
                "RUCK": "RUC", "KEY_FORWARD": "FWD", "MEDIUM_FORWARD": "FWD"}
DEFAULT_POSITION = "MID"
LIST_COLUMNS = ("season", "team", "player_id", "given_name", "surname", "date_of_birth", "draft_year", "debut_year",
                "afl_position")


def club_lists(raw: pd.DataFrame) -> pd.DataFrame:
    """raw_afl_squads rows -> LIST_COLUMNS with teams.name club names (one row per season x club x player)."""
    out = raw.rename(columns={"provider_id": "player_id"}).copy()
    out["team"] = out["team"].map(lambda t: SQUAD_TEAMS.get(t, t))
    out["season"] = out["season"].astype(int)
    return out[list(LIST_COLUMNS)].drop_duplicates(["season", "team", "player_id"]).reset_index(drop=True)


def fallback_position(last_on_field, afl_position) -> str:
    """A position for a player AFL Fantasy doesn't list: his last on-field line, else his AFL position, else MID."""
    group = position_group(last_on_field)
    if group in LINE_POSITION:
        return LINE_POSITION[group]
    return AFL_POSITION.get(afl_position, DEFAULT_POSITION)


def current_positions(season_list: pd.DataFrame, last_on_field: dict[str, str],
                      article: dict[str, list[str]] | None = None) -> pd.DataFrame:
    """(player_id, positions, fallback) for every listed player: the season's pre-season positions
    (position_lists.match_position_list), else a fallback line."""
    listed = article or {}
    rows = []
    for r in season_list.drop_duplicates("player_id").itertuples(index=False):
        positions = listed.get(r.player_id) or []
        if positions:
            rows.append((r.player_id, positions, False))
        else:
            rows.append((r.player_id, [fallback_position(last_on_field.get(r.player_id), r.afl_position)], True))
    return pd.DataFrame(rows, columns=["player_id", "positions", "fallback"])


def position_changes(current: pd.DataFrame, stored: dict[str, tuple[list[str], bool]]) -> pd.DataFrame:
    """The rows of `current` to add once the season has started: players with no stored row, and players on a
    fallback line whose positions or flag differ from it. A stored AFL Fantasy position is left alone: only an update
    article changes it (`current` holds the pre-season article, which would undo the update)."""
    keep = []
    for r in current.itertuples(index=False):
        held = stored.get(r.player_id)
        keep.append(held is None or (held[1] and held != (list(r.positions), bool(r.fallback))))
    return current[np.array(keep, dtype=bool)].reset_index(drop=True)
