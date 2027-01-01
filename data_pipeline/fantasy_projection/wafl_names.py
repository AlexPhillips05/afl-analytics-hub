"""Rows from the WAFL's own site (fetch_wafl_stats.R) carry a printed name, a WAFL club and no AFL id: matched here.
Pure.

Only a player who could be that name is a candidate, to keep namesakes out: for season S, those on West Coast's list
in S if he played for West Coast's WAFL side, those on Fremantle's if he played for Peel Thunder, and at any WAFL club
those on any list in S+1 who were on none in S."""
import pandas as pd

from fantasy_projection.position_lists import article_club, normalise_name

PREFIX = "WAFL-"
# AFL club -> the WAFL side its listed players play for, as the WAFL site names it.
_WAFL_SIDE = {article_club("West Coast"): "West Coast", article_club("Fremantle"): "Peel Thunder"}
# (season, the WAFL's name) -> the name on the club's list, each checked by hand against raw_afl_squads.
_LISTED_AS: dict[tuple[int, str], str] = {}


def _candidates(squads: pd.DataFrame, season: int) -> dict[str, dict[str, str | None]]:
    """Normalised listed name -> {id: the WAFL side he would have played for, None for any}."""
    this, after = squads[squads["season"] == season], squads[squads["season"] == season + 1]
    names: dict[str, dict[str, str | None]] = {}
    for r in this.itertuples(index=False):
        side = _WAFL_SIDE.get(article_club(r.team))
        if side:
            names.setdefault(normalise_name(f"{r.given_name} {r.surname}"), {})[r.player_id] = side
    for r in after[~after["player_id"].isin(this["player_id"])].itertuples(index=False):
        names.setdefault(normalise_name(f"{r.given_name} {r.surname}"), {})[r.player_id] = None
    return names


def match_wafl_ids(rows: pd.DataFrame, squads: pd.DataFrame) -> pd.Series:
    """rows (season, player_id, player_name, club) -> player_id, an AFL id for a WAFL-site row whose name and club
    allow one candidate, and no other WAFL player that season could be him. Anything else keeps its own id.

    `squads`: season, player_id, given_name, surname, team."""
    out = rows["player_id"].copy()
    wafl = rows[rows["player_id"].str.startswith(PREFIX)]
    for season, games in wafl.groupby("season"):
        season = int(season)
        candidates = _candidates(squads, season)
        could_be = {}
        for player, his in games.groupby("player_id", sort=False):
            # The site prints some players differently from game to game: the commonest spelling names him, and of
            # equally common ones, one that is a candidate's.
            keys = [normalise_name(_LISTED_AS.get((season, n), n)) for n in his["player_name"].mode()]
            key = next((k for k in keys if k in candidates), keys[0])
            clubs = set(his["club"])
            could_be[player] = [i for i, side in candidates.get(key, {}).items() if side is None or side in clubs]
        claims = [i for ids in could_be.values() for i in ids]
        found = {p: ids[0] for p, ids in could_be.items() if len(ids) == 1 and claims.count(ids[0]) == 1}
        out.loc[games.index] = games["player_id"].replace(found)
    return out
