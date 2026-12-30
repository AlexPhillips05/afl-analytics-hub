"""Printed players in an outside ranking -> our player ids. Pure."""
import pandas as pd

from fantasy_projection.position_lists import CLUB_CODES, _find, _letters, _prepared, _tokens

# The two-letter club codes source1 uses, beyond those the position articles use.
_EXTRA_CODES = {"ad": "Adelaide", "ca": "Carlton", "cw": "Collingwood", "es": "Essendon", "fr": "Fremantle",
                "ge": "Geelong", "gc": "Gold Coast", "hw": "Hawthorn", "me": "Melbourne", "ri": "Richmond",
                "sk": "St Kilda", "sy": "Sydney", "wc": "West Coast"}
CODES = CLUB_CODES | _EXTRA_CODES
# First names whose short form starts with another letter; the rest match on surname, first initial and club.
_SHORT_FORMS = {"paddy": "patrick", "patrick": "paddy", "patty": "paddy"}
CHECKED_ROWS, MIN_MATCHED = 300, 0.95


def match_ranks(ranks: pd.DataFrame, season_list: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """(rows player_id, rank for each matched player, ["12 Name (CLUB)" not matched]). A player printed twice keeps
    his better rank."""
    players = _prepared(season_list)
    rows, unmatched = [], []
    for r in ranks.itertuples(index=False):
        club = CODES.get(_letters(str(r.club)))
        hits = _find(r.player_name, club, players)
        if len(hits) != 1 and (short := _SHORT_FORMS.get(_letters(_tokens(r.player_name)[0]))):
            hits = _find(" ".join([short, *_tokens(r.player_name)[1:]]), club, players)
        if len(hits) == 1:
            rows.append((hits[0], int(r.rank)))
        else:
            unmatched.append(f"{r.rank} {r.player_name} ({r.club})")
    frame = pd.DataFrame(rows, columns=["player_id", "rank"]).sort_values("rank")
    return frame.drop_duplicates("player_id", ignore_index=True), unmatched


def enough_matched(ranks: pd.DataFrame, matched: pd.DataFrame) -> bool:
    """Whether at least MIN_MATCHED of the first CHECKED_ROWS ranked players were matched."""
    top = ranks["rank"].nsmallest(CHECKED_ROWS)
    return len(top) > 0 and matched["rank"].isin(top).sum() >= MIN_MATCHED * len(top)
