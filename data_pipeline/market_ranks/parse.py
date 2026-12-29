"""Outside rankings for the mock draft's market order, from the files as downloaded. Each reader returns rank (1 =
first), player_name and club (as printed), best first. Pure."""
import io
import re

import pandas as pd

COLUMNS = ["rank", "player_name", "club"]
_DETAIL = re.compile(r"^([A-Z]{2,3}) · [A-Z/]+")   # "GE · MID · 25yo"


def read_keeppod(text: str) -> pd.DataFrame:
    """KeepPod's page copied as text: a rank line, the name, then "club · positions · age". "NR" (not ranked) players
    are left out."""
    lines = [line.strip() for line in text.splitlines()]
    rows = []
    for rank, name, detail in zip(lines, lines[1:], lines[2:]):
        club = _DETAIL.match(detail)
        if rank.isdigit() and club:
            rows.append((int(rank), name, club.group(1)))
    return pd.DataFrame(rows, columns=COLUMNS).sort_values("rank", ignore_index=True)


def read_keeper(text: str) -> pd.DataFrame:
    """Keeper Fantasy's player export (CSV), ranked by its projected average. Players on Tasmania's list, who don't
    play this season, are left out."""
    players = pd.read_csv(io.StringIO(text))
    players = players[players["team"] != "TAS"].sort_values("projAvg", ascending=False, kind="stable")
    return pd.DataFrame({"rank": range(1, len(players) + 1), "player_name": players["name"].to_numpy(),
                         "club": players["team"].to_numpy()}, columns=COLUMNS)


READERS = {"keeppod": read_keeppod, "keeper": read_keeper}
