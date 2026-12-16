"""The AFL.com.au injury list (raw_afl_injury_list) as structured reports: each printed estimated return parsed into a
kind and a range of weeks, and each table's rows matched to listed players. Pure.

Kinds: "test" (may play this week; also "Available"), "tbc" (no estimate yet: "TBC", "TBA", "Assess"; also anything
unrecognised), "weeks" (weeks_lo to weeks_hi games out: "1 week", "1-2 weeks", "Five matches", "3+ weeks", "6-plus
weeks", "3-4 months", "Round 15" once the round is known, "Short term" 1-3, "Medium term" 4-8, concussion
"Protocols" 1-2), "season" ("Season", "Indefinite", "Inactive", "Long term"). A week is one of his club's games.
"""
import re

import pandas as pd

from fantasy_projection.position_lists import _find, _letters, _prepared, article_club

KINDS = ("test", "tbc", "weeks", "season")
OPEN_ENDED_EXTRA = 2       # "3+ weeks": out 3 to 5
REPORT_COLUMNS = ("player_id", "team", "injury", "estimated_return", "kind", "weeks_lo", "weeks_hi")
_NUMBER = r"(\d+)"
_WORDS = {w: str(i) for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve".split())}
WEEKS_PER_MONTH = 4.33
SHORT_TERM, MEDIUM_TERM, PROTOCOLS = (1, 3), (4, 8), (1, 2)
_DASH = r"\s*(?:-|–|—|to)\s*"


def parse_return(text, next_round: int | None = None) -> tuple[str, int | None, int | None]:
    """A printed estimated return -> (kind, weeks_lo, weeks_hi). `next_round`: the round of his club's next game, to
    turn "Round 15" into weeks (without it, "Round N" is "tbc")."""
    t = re.sub(r"\s+", " ", str(text or "")).strip().lower()
    t = re.sub(r"\b(" + "|".join(_WORDS) + r")\b", lambda m: _WORDS[m[1]], t)
    t = re.sub(r"(\d)-plus\b", r"\1+", t)
    if not t:
        return "tbc", None, None
    if t.startswith("test") or t == "available":
        return "test", None, None
    if "protocol" in t:                           # concussion protocols: at least 12 days
        return "weeks", *PROTOCOLS
    if t == "short term":
        return "weeks", *SHORT_TERM
    if t == "medium term":
        return "weeks", *MEDIUM_TERM
    if m := re.fullmatch(rf"{_NUMBER}(?:{_DASH}{_NUMBER})? months?", t):
        lo = round(int(m[1]) * WEEKS_PER_MONTH)
        return "weeks", lo, round(int(m[2] or m[1]) * WEEKS_PER_MONTH)
    if any(word in t for word in ("season", "indefinite", "inactive", "long term", "long-term")):
        return "season", None, None
    if m := re.fullmatch(rf"{_NUMBER}{_DASH}{_NUMBER} (?:weeks?|matches|games)", t):
        lo, hi = int(m[1]), int(m[2])
        return "weeks", min(lo, hi), max(lo, hi)
    if m := re.fullmatch(rf"{_NUMBER}\+ (?:weeks?|matches|games)", t):
        return "weeks", int(m[1]), int(m[1]) + OPEN_ENDED_EXTRA
    if m := re.fullmatch(rf"{_NUMBER} (?:weeks?|match(?:es)?|games?)", t):
        return "weeks", int(m[1]), int(m[1])
    if (m := re.fullmatch(r"(?:early |mid |late )?(?:round|rd|r) ?(\d+)", t)) and next_round is not None:
        weeks = max(int(m[1]) - next_round, 0)
        return ("test", None, None) if weeks == 0 else ("weeks", weeks, weeks)
    return "tbc", None, None


def table_club(hint, names: list[str], players: pd.DataFrame) -> str | None:
    """The club a table belongs to: its hint when one of its parts names a club ("Adelaide Crows", "ADEL"), else the club
    most of its names match uniquely (at least two of them, or its only name)."""
    for part in str(hint or "").split("|"):
        if club := article_club(part.strip()):
            return club
    clubs = []
    for name in names:
        hits = players[players["key"] == "".join(_letters(w) for w in name.split())]
        if len(hits) == 1:
            clubs.append(hits["team"].iloc[0])
    if not clubs:
        return None
    best = pd.Series(clubs).value_counts()
    return best.index[0] if best.iloc[0] >= min(2, len(names)) else None


def match_reports(raw: pd.DataFrame, season_list: pd.DataFrame, next_rounds: dict[str, int] | None = None
                  ) -> tuple[pd.DataFrame, list[str]]:
    """One snapshot's rows (table_index, club_hint, player_name, injury, estimated_return) -> (REPORT_COLUMNS rows,
    ["Name (table N)" not matched]). A name matches at the table's club as the positions articles' do; a table with no
    club is matched name by name across the league. `next_rounds`: each club's next round, for "Round N" returns."""
    players = _prepared(season_list)
    out, unmatched = [], []
    for index, table in raw.groupby("table_index", sort=True):
        club = table_club(table["club_hint"].iloc[0], table["player_name"].tolist(), players)
        for r in table.itertuples(index=False):
            hits = _find(r.player_name, club, players)
            if len(hits) != 1:
                unmatched.append(f"{r.player_name} (table {index})")
                continue
            team = players.loc[players["player_id"] == hits[0], "team"].iloc[0]
            kind, lo, hi = parse_return(r.estimated_return, (next_rounds or {}).get(team))
            out.append((hits[0], team, r.injury, r.estimated_return, kind, lo, hi))
    frame = pd.DataFrame(out, columns=list(REPORT_COLUMNS)).astype({"weeks_lo": "Int64", "weeks_hi": "Int64"})
    return frame.drop_duplicates("player_id", keep="first").reset_index(drop=True), unmatched
