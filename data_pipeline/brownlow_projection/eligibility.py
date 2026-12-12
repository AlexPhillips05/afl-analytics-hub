"""Players who can't win the Brownlow in a season: suspended at any point of the home-and-away season. They still
poll (and take votes from others); they just can't win. A projection treats a player as ineligible only from the
round of the game the ban came from (`from_round`): before that the ban wasn't known.

Upkeep: add a line when a suspension is confirmed (Tribunal or Match Review outcome), with the club's AFL Tables name
("Footscray", "GWS", ...), `from_round` (the round of the incident) and the source in the reason. Delete it if
the ban is overturned on appeal. A name that matches no player,
or more than one, stops the projection with the entry shown."""
from collections import defaultdict
from dataclasses import dataclass

import pandas as pd

from brownlow.names import find_player


@dataclass(frozen=True)
class Ineligible:
    season: int
    name: str      # as written on the AFL site, e.g. "Nick Daicos"
    club: str      # AFL Tables club name
    from_round: int  # round of the game the ban came from: blocked in projections made after that round
    reason: str    # ban, round and source


INELIGIBLE: list[Ineligible] = [
    # 2022: none. Patrick Cripps (Carlton) was suspended, but the AFL Appeals Board overturned it; he won the medal.
    Ineligible(2023, "Caleb Serong", "Fremantle", 17,
               "suspended by the AFL Tribunal during the year (missed only R18 in our data: ban from R17); polled 24*. "
               "en.wikipedia.org/wiki/2023_Brownlow_Medal"),
    Ineligible(2024, "Isaac Heeney", "Sydney", 17,
               "suspended by the AFL Tribunal during the year (missed R18; the R17 match report mentions MRO trouble; "
               "his R24 absence is separate); polled 28*. en.wikipedia.org/wiki/2024_Brownlow_Medal"),
    # 2025: none marked in the count's published leaderboard (en.wikipedia.org/wiki/2025_Brownlow_Medal).
    Ineligible(2026, "Harley Reid", "West Coast", 24,
               "ineligible due to suspension (played every game, so the ban comes from his last H&A game, R24, served "
               "after the season); polled 15. en.wikipedia.org/wiki/2026_Brownlow_Medal (club table "
               "footnote). Sydney's five club-suspended players after R23 stayed eligible (AFL ruling, same page)"),
]


def resolve(entries: list[Ineligible], appearances: pd.DataFrame) -> dict[int, dict[str, int]]:
    """season -> {player id: from_round}, looking each entry up among the players who played for that club that
    season."""
    out: dict[int, dict[str, int]] = defaultdict(dict)
    problems = []
    for e in entries:
        cands = appearances[(appearances["season"] == e.season) & (appearances["team"] == e.club)]
        cands = cands.drop_duplicates("player_id")[["player_id", "given_name", "surname"]]
        pid = find_player(e.name, cands) if not cands.empty else None
        if pid is None:
            problems.append(f"{e.season} {e.name} ({e.club}): matches no player, or more than one")
        else:
            out[e.season][pid] = e.from_round
    if problems:
        raise ValueError("INELIGIBLE entries that can't be matched:\n  " + "\n  ".join(problems))
    return dict(out)


def blocked(resolved_season: dict[str, int], round_: int) -> set[str]:
    """Ids of the season's ineligible players already banned as of a projection after `round_`."""
    return {pid for pid, from_round in resolved_season.items() if from_round <= round_}
