"""AFL Fantasy's player file as stored raw: prices matched to our players, and how its positions compare. Pure."""
import pandas as pd


def _ids(raw: pd.DataFrame) -> pd.Series:
    return "CD_I" + raw["fantasy_id"].astype(int).astype(str)


def price_rows(raw: pd.DataFrame, known: set[str]) -> tuple[pd.DataFrame, list[str]]:
    """(player_id, round, price, status, owned_by, fetched_at per player per round; names of players we don't have)."""
    rows = raw.assign(player_id=_ids(raw))
    found = rows["player_id"].isin(known)
    lost = rows[~found].drop_duplicates("player_id")
    columns = ["player_id", "round", "price", "status", "owned_by", "fetched_at"]
    return (rows.loc[found, columns].sort_values(["round", "player_id"]).reset_index(drop=True),
            (lost["given_name"] + " " + lost["surname"]).tolist())


def last_seasons(raw: pd.DataFrame, started: bool) -> bool:
    """Whether the file must still hold last season's prices: before a season's first game only Round 1 has any. Stored,
    they would block the real ones, as an earlier round never replaces a later one."""
    return not started and int(raw["round"].max()) > 1


def position_differences(raw: pd.DataFrame, ours: dict[str, list[str]]) -> list[str]:
    """Players whose positions in the file aren't the ones we hold."""
    out = []
    for r in raw.assign(player_id=_ids(raw)).drop_duplicates("player_id").itertuples(index=False):
        theirs = r.positions.split(",")
        held = ours.get(r.player_id)
        if held is not None and set(held) != set(theirs):
            out.append(f"{r.given_name} {r.surname}: ours {'/'.join(held)}, AFL Fantasy's {'/'.join(theirs)}")
    return out
