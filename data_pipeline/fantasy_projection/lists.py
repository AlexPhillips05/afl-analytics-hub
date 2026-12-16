"""Club lists, AFL Fantasy positions and benchmarks from the raw fetches. Pure."""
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
BENCHMARK_COLUMNS = ("player_id", "proj_avg", "status", "cost", "adp", "owned_by")


def club_lists(raw: pd.DataFrame) -> pd.DataFrame:
    """raw_afl_squads rows -> LIST_COLUMNS with teams.name club names (one row per season x club x player)."""
    out = raw.rename(columns={"provider_id": "player_id"}).copy()
    out["team"] = out["team"].map(lambda t: SQUAD_TEAMS.get(t, t))
    out["season"] = out["season"].astype(int)
    return out[list(LIST_COLUMNS)].drop_duplicates(["season", "team", "player_id"]).reset_index(drop=True)


def parse_positions(text) -> list[str]:
    if not isinstance(text, str):
        return []
    return [p for p in text.split(",") if p in POSITIONS]


def fallback_position(last_on_field, afl_position) -> str:
    """A position for a player AFL Fantasy doesn't list: his last on-field line, else his AFL position, else MID."""
    group = position_group(last_on_field)
    if group in LINE_POSITION:
        return LINE_POSITION[group]
    return AFL_POSITION.get(afl_position, DEFAULT_POSITION)


def _fantasy_positions(fantasy: pd.DataFrame) -> dict[str, list[str]]:
    return {f"CD_I{int(fid)}": parse_positions(pos) for fid, pos in zip(fantasy["fantasy_id"], fantasy["positions"])}


def current_positions(season_list: pd.DataFrame, fantasy: pd.DataFrame, last_on_field: dict[str, str],
                      article: dict[str, list[str]] | None = None) -> pd.DataFrame:
    """(player_id, positions, fallback) for every listed player: AFL Fantasy's 1-3 positions, else a fallback.

    `article`: the season's pre-season positions (position_lists.match_position_list); the AFL Fantasy file, when
    given, overrides them (it carries mid-season changes). Pass an empty file when it is still last season's game."""
    listed = {**(article or {}), **(_fantasy_positions(fantasy) if len(fantasy) else {})}
    rows = []
    for r in season_list.drop_duplicates("player_id").itertuples(index=False):
        positions = listed.get(r.player_id) or []
        if positions:
            rows.append((r.player_id, positions, False))
        else:
            rows.append((r.player_id, [fallback_position(last_on_field.get(r.player_id), r.afl_position)], True))
    return pd.DataFrame(rows, columns=["player_id", "positions", "fallback"])


def position_changes(current: pd.DataFrame, stored: dict[str, tuple[list[str], bool]]) -> pd.DataFrame:
    """Rows of `current` whose positions or fallback flag differ from the player's latest stored row (or who have
    none)."""
    keep = [stored.get(r.player_id) != (list(r.positions), bool(r.fallback)) for r in current.itertuples(index=False)]
    return current[np.array(keep, dtype=bool)].reset_index(drop=True)


def benchmarks(fantasy: pd.DataFrame, list_ids: set[str]) -> tuple[pd.DataFrame, int]:
    """AFL Fantasy's projection and status for listed players; also how many file players match no list player."""
    rows = fantasy.assign(player_id=[f"CD_I{int(f)}" for f in fantasy["fantasy_id"]])
    matched = rows["player_id"].isin(list_ids)
    return rows.loc[matched, list(BENCHMARK_COLUMNS)].reset_index(drop=True), int((~matched).sum())


def stale_fantasy_file(fantasy: pd.DataFrame, season_started: bool) -> bool:
    """True when the file is still last season's game: the season hasn't started but the file has games played."""
    return (not season_started) and float(pd.to_numeric(fantasy["games_played"], errors="coerce").fillna(0).sum()) > 0


def stale_benchmark_reason(fantasy_at, squads_at, now) -> str | None:
    """Why the AFL Fantasy file is too old to benchmark against (None if it is fresh enough).

    Stale when older than 2 days, or fetched over a day before the latest squads fetch."""
    if fantasy_at is None:
        return None
    if now - fantasy_at > pd.Timedelta(days=2):
        return f"the AFL Fantasy file was fetched {fantasy_at:%Y-%m-%d %H:%M}, over 2 days ago"
    if squads_at is not None and fantasy_at < squads_at - pd.Timedelta(days=1):
        return f"the AFL Fantasy file ({fantasy_at:%Y-%m-%d}) is older than the squads fetch ({squads_at:%Y-%m-%d})"
    return None
