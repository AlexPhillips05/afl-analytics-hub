"""Draft entries: the raw Wikipedia rows (raw_draft_picks) cleaned and matched to players. Every pick counts, including
players who never debuted: the AFL API's own draft fields are blank for most who have left, which gives their future
away. Pure."""
import re

import pandas as pd

from fantasy_projection.position_lists import _find, _prepared, article_club

COLUMNS = ["player_id", "year", "kind", "pick"]
# First match wins: a mid-season draft is also called a rookie draft.
_KINDS = (("mid-season", "mid_season"), ("national draft", "national"), ("rookie draft", "rookie"),
          ("pre-season draft", "pre_season"))
_NOT_A_NAME = re.compile(r"^(pass(ed)?|[-\u2013\u2014]*)$", re.IGNORECASE)
# A note the 2011 page runs onto the end of a name.
_NOTE = re.compile(r"Queensland priority selection$")
# (draft year, Wikipedia's name) -> the name on the club's list, each checked by hand against raw_afl_squads.
_LISTED_AS = {(2013, "Billy Hartung"): "William Hartung", (2014, "Jermaine Miller-Lewis"): "Jermaine Lewis",
              (2017, "Billy Hartung"): "William Hartung", (2018, "Lachie Young"): "Lachlan Young",
              (2020, "Matthew McLeod-Allison"): "Matthew Allison", (2026, "Angus White"): "Gus White"}


def entry_kind(section: str) -> str:
    text = section.lower()
    return next((kind for words, kind in _KINDS if words in text), "other")


def clean_name(printed: str) -> str:
    """"Christian Petracca*[12]" -> "Christian Petracca"."""
    plain = re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]|\([^)]*\)|[*\u2020\u2021^#]", "", printed)).strip()
    return _NOTE.sub("", plain).strip()


def match_entries(raw: pd.DataFrame, squads: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """raw (year, section, pick, player_name, club) -> (COLUMNS, ["2015 Name (club)" not matched]).

    `squads`: season, player_id, given_name, surname, team. A player is looked for on his first list (that season for a
    mid-season pick, else the next), then on the one after."""
    lists = {int(s): _prepared(g.assign(team=g["team"].map(article_club))) for s, g in squads.groupby("season")}
    rows, unmatched = [], []
    for r in raw.itertuples(index=False):
        name, kind, year = clean_name(str(r.player_name)), entry_kind(r.section), int(r.year)
        if _NOT_A_NAME.match(name):
            continue
        first = year if kind == "mid_season" else year + 1
        hits = []
        for season in (first, first + 1):
            if season in lists and len(hits) != 1:
                hits = _find(_LISTED_AS.get((year, name), name), article_club(r.club), lists[season])
        if len(hits) == 1:
            rows.append((hits[0], year, kind, None if pd.isna(r.pick) else int(r.pick)))
        else:
            unmatched.append(f"{year} {name} ({r.club})")
    out = pd.DataFrame(rows, columns=COLUMNS).drop_duplicates(["player_id", "year", "kind"])
    return out.reset_index(drop=True), unmatched
