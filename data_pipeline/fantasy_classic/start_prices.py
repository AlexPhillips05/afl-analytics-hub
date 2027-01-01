"""Starting Classic prices from the yearly lists' saved pages: the table's rows, and who they are. Pure."""
import html
import re

import pandas as pd

from fantasy_projection.position_lists import _find, _prepared, article_club


def _text(cell: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", cell))).strip()


def price_list(page: str) -> pd.DataFrame:
    """player_name, club (None if not printed), positions, price from the page's table. Column order varies by year."""
    rows = [[_text(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", r, re.S)]
            for r in re.findall(r"<tr[^>]*>(.*?)</tr>", page, re.S)]
    header = next(r for r in rows if any("player" == c.lower() for c in r) and any("price" in c.lower() for c in r))
    names = [c.lower() for c in header]
    player, position = names.index("player"), next(i for i, c in enumerate(names) if c.startswith("position"))
    club = names.index("club") if "club" in names else None
    price = next(i for i, c in enumerate(names) if re.search(r"\bprice\b", c))
    out = [(r[player], r[club] if club is not None else None, r[position], int(digits))
           for r in rows if len(r) == len(header) and r is not header
           and (digits := re.sub(r"[^0-9]", "", r[price]))]
    return pd.DataFrame(out, columns=["player_name", "club", "positions", "price"])


def match_prices(rows: pd.DataFrame, season_list: pd.DataFrame) -> tuple[dict[str, int], list[str]]:
    """({player_id: starting price}, names not matched to one listed player). `season_list`: as match_position_list."""
    players = _prepared(season_list)
    found, lost = {}, []
    for r in rows.itertuples(index=False):
        hits = _find(r.player_name, article_club(r.club), players)
        if len(hits) == 1 and hits[0] not in found:
            found[hits[0]] = r.price
        else:
            lost.append(r.player_name)
    return found, lost
