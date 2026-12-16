"""AFL Fantasy's positions from the articles (raw_fantasy_position_lists): the yearly pre-season "every player, every
position" articles and the in-season DPP/TPP updates. Position text, club codes and matching printed names to listed
players. Pure."""
import re
import unicodedata
from difflib import SequenceMatcher

import pandas as pd

from fantasy_projection.lists import POSITIONS

# Every spelling the articles have used for each club, normalised (lower case, letters only) -> teams.name. Includes
# the clubs' Sir Doug Nicholls Round names, which some 2025-2026 update articles print (Narrm, Yartapuulti, ...).
_CLUB_SPELLINGS = {
    "Adelaide": "ade adel adelaide adelaidecrows kuwarna", "Brisbane Lions": "bl brl brisbane brisbanelions",
    "Carlton": "car carl carlton", "Collingwood": "col coll collingwood", "Essendon": "ess essendon",
    "Fremantle": "fre frem fremantle walyalup", "Geelong": "gee geel geelong geelongcats",
    "Gold Coast": "gcs goldcoast goldcoastsuns", "GWS": "gws gwsgiants greaterwesternsydney",
    "Hawthorn": "haw hawthorn", "Melbourne": "mel melb melbourne narrm", "North Melbourne": "nm nth northmelbourne",
    "Port Adelaide": "pa pta port portadelaide yartapuulti", "Richmond": "ric rich richmond",
    "St Kilda": "stk stkilda euroyroke", "Sydney": "syd sydney sydneyswans",
    "West Coast": "wce westcoast westcoasteagles waalitjmarawar", "Footscray": "wb wbd western westernbulldogs",
}
CLUB_CODES = {code: team for team, codes in _CLUB_SPELLINGS.items() for code in codes.split()}
SUFFIXES = {"jnr", "jr", "snr", "sr"}
CLOSE_SURNAME = 0.8   # spelling similarity for a misspelt surname ("Mongomerie") with the same first name and club


def _letters(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", plain.lower())


def article_positions(text) -> list[str]:
    """"RUCK/FWD" -> ["RUC", "FWD"], in AFL Fantasy's order (DEF, MID, RUC, FWD); anything unknown -> []."""
    if not isinstance(text, str):
        return []
    found = {"RUC" if p.strip().upper() == "RUCK" else p.strip().upper() for p in text.split("/")}
    return [p for p in POSITIONS if p in found]


def article_club(printed) -> str | None:
    return CLUB_CODES.get(_letters(printed)) if isinstance(printed, str) else None


def _tokens(name: str) -> list[str]:
    """Name words without middle initials ("Callum M. Brown") or a suffix ("Alwyn Davey Jnr")."""
    words = [w for w in name.split() if _letters(w) not in SUFFIXES or w == name.split()[0]]
    return [w for i, w in enumerate(words) if not (0 < i < len(words) - 1 and len(_letters(w)) <= 1)]


def normalise_name(name: str) -> str:
    return _letters("".join(_tokens(name)))


def _find(name: str, club: str | None, players: pd.DataFrame) -> list[str]:
    """Player ids the printed name could be, by the rules in match_position_list (one id = a match)."""
    words = [_letters(w) for w in _tokens(name)]
    given, at_club = words[0], players[players["team"] == club]
    named = players[players["key"] == "".join(words)]
    if len(hits := named.loc[named["team"] == club, "player_id"].tolist()) or len(named) == 1:
        return hits or named["player_id"].tolist()
    if len(words) < 2:
        return []
    for surname in dict.fromkeys(["".join(words[1:]), words[-1]]):        # "Hewago Paul Oea": also just "Oea"
        same = at_club[(at_club["last"] == surname) & (at_club["first"].str[:1] == given[:1])]
        if len(same) == 1:
            return same["player_id"].tolist()
    close = at_club[(at_club["first"] == given) & at_club["last"].map(
        lambda last: SequenceMatcher(None, last, "".join(words[1:])).ratio() >= CLOSE_SURNAME).astype(bool)]
    return close["player_id"].tolist()


def update_rows(update: pd.DataFrame, season_list: pd.DataFrame, held: dict[str, list[str]]
                ) -> tuple[pd.DataFrame, list[str], list[str]]:
    """An in-season DPP/TPP update's rows (player_name, club, old_positions, positions), matched as the pre-season
    article's are -> (fantasy_positions rows: player_id, positions, fallback False; ["Name (club)" not matched];
    ["Name: held X, article says ..."] where the article's third column agrees with `held` (the positions we hold for
    him before the update) neither as his old positions nor as the one added). The new positions win either way."""
    players = _prepared(season_list)
    rows, unmatched, disagree = [], [], []
    for r in update.itertuples(index=False):
        positions = article_positions(r.positions)
        hits = _find(r.player_name, article_club(r.club), players)
        if len(hits) != 1 or not positions:
            unmatched.append(f"{r.player_name} ({r.club})")
            continue
        # The third column is the old positions in some articles and the position added in others ("Max Holmes |
        # DEF | DEF/MID" for a MID): either reading agrees with what we hold.
        third, before = set(article_positions(r.old_positions)), set(held.get(hits[0], []))
        if before and third and third != before and set(positions) != before | third:
            disagree.append(f"{r.player_name}: held {'/'.join(held[hits[0]])}, article says {r.old_positions} -> "
                            f"{r.positions}")
        rows.append((hits[0], positions))
    frame = pd.DataFrame(rows, columns=["player_id", "positions"]).drop_duplicates("player_id", keep="last")
    return frame.assign(fallback=False), unmatched, disagree


def _prepared(season_list: pd.DataFrame) -> pd.DataFrame:
    """The season's listed players with the name keys _find matches on."""
    # His first given name only: a listed "Bailey J." is "bailey", as a printed "Bailey J. Williams" is (middle initials
    # dropped), so two Bailey Williamses are told apart by club rather than one taking the other's row.
    players = season_list.drop_duplicates("player_id").assign(
        first=lambda d: d["given_name"].map(lambda g: _letters(str(g).split()[0]) if str(g).split() else ""),
        last=lambda d: d["surname"].map(_letters))
    players["key"] = players["first"] + players["last"]
    return players


def match_position_list(article: pd.DataFrame, season_list: pd.DataFrame) -> tuple[dict[str, list[str]], list[str]]:
    """Article rows (player_name, club, positions) -> ({player_id: positions}, ["Name (club)" not matched]).

    A row matches, in order: its full name at its club; its full name if only one listed player has it (a trade the
    article caught before the lists did, or the reverse); at its club, its surname (or last word, past a middle name)
    and first initial if only one player there has them ("Thomas" / "Tom"); at its club,
    the same first name and a surname spelt within CLOSE_SURNAME ("Mongomerie"). Otherwise it is left out."""
    players = _prepared(season_list)
    matched, unmatched = {}, []
    for r in article.itertuples(index=False):
        positions = article_positions(r.positions)
        hits = _find(r.player_name, article_club(r.club), players)
        if len(hits) == 1 and positions:
            matched[hits[0]] = positions
        elif (label := f"{r.player_name} ({r.club})") not in unmatched:
            unmatched.append(label)
    return matched, unmatched
