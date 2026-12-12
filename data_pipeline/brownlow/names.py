"""Player-name and team-name matching across AFL Tables, the AFL API and the AFL Coaches Association."""
import re
import unicodedata

import pandas as pd

from elo.venues import TEAM_STATE

# fitzRoy coaches-votes team names -> AFL Tables names (keys of elo/venues.py).
COACHES_TEAMS: dict[str, str] = {
    "Adelaide Crows": "Adelaide", "Brisbane Lions": "Brisbane Lions", "Carlton": "Carlton",
    "Collingwood": "Collingwood", "Essendon": "Essendon", "Fremantle": "Fremantle", "Geelong Cats": "Geelong",
    "Gold Coast Suns": "Gold Coast", "GWS Giants": "GWS", "Hawthorn": "Hawthorn", "Melbourne": "Melbourne",
    "North Melbourne": "North Melbourne", "Port Adelaide": "Port Adelaide", "Richmond": "Richmond",
    "St Kilda": "St Kilda", "Sydney Swans": "Sydney", "West Coast Eagles": "West Coast",
    "Western Bulldogs": "Footscray",
}

# Club codes in coaches-votes player names ("Isaac Heeney (SYD)") -> AFL Tables names. Two players in one game can
# share a name (Sydney's and West Coast's Josh Kennedy), so a coaches vote is looked up in its own team only.
CLUB_CODES: dict[str, str] = {
    "ADEL": "Adelaide", "BL": "Brisbane Lions", "CARL": "Carlton", "COLL": "Collingwood", "ESS": "Essendon",
    "FRE": "Fremantle", "GCFC": "Gold Coast", "GEEL": "Geelong", "GWS": "GWS", "HAW": "Hawthorn", "MELB": "Melbourne",
    "NMFC": "North Melbourne", "PORT": "Port Adelaide", "RICH": "Richmond", "STK": "St Kilda", "SYD": "Sydney",
    "WB": "Footscray", "WCE": "West Coast",
}

# Normalised full name as AFL Tables or the coaches write it -> normalised AFL API full name, for players the
# first-name / initial rules can't link (add one when load_player_matches.py lists an unlinked player).
NAME_ALIASES: dict[str, str] = {
    "malcolmrosasjr": "malcolmrosas",
    # Real players the given-name compatibility rule of find_player rejects: the sources spell the first name
    # differently (the AFL API uses the name the player is known by; the coaches and AFL Tables the formal one).
    "jamesbartel": "jimmybartel", "josephfonti": "joefonti", "michaelpyke": "mikepyke",
    "taylorbyrne": "talorbyrne", "thomasboyd": "tomboyd", "thomaslogan": "tomlogan", "tomcole": "thomascole",
}

# Coaches-votes entries that name the wrong player: (season, round index, name as published) -> the player who played
# (per the AFL API team sheet). Only for confirmed mistakes at the source.
COACHES_CORRECTIONS: dict[tuple[int, int, str], str] = {
    # 2023 round 12 Port Adelaide v Hawthorn: Willie Rioli didn't play; Junior Rioli did.
    (2023, 12, "William Rioli (PORT)"): "Junior Rioli (PORT)",
}
# Coaches-votes games listed with the wrong teams: (season, round index, home, away as published) -> (home, away),
# coaches team names.
COACHES_GAME_CORRECTIONS: dict[tuple[int, int, str, str], tuple[str, str]] = {
    (2018, 16, "Collingwood", "Collingwood"): ("Essendon", "Collingwood"),   # Essendon v Collingwood
}

_CLUB_CODE = re.compile(r"\s*\([A-Z]+\)\s*$")


def map_coaches_team(name: str) -> str:
    try:
        team = COACHES_TEAMS[name]
    except KeyError:
        raise ValueError(f"Unknown coaches-votes team {name!r}: add it to brownlow/names.py") from None
    assert team in TEAM_STATE
    return team


def normalise(name: str) -> str:
    """Lower-case ASCII letters only: "Callum Ah Chee" -> "callumahchee", "O'Meara" -> "omeara"."""
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", ascii_name.lower())


def club_team(player_name: str) -> str | None:
    """"Justin McInerney (SYD)" -> "Sydney"; None when the code is missing or unknown."""
    match = _CLUB_CODE.search(player_name)
    return CLUB_CODES.get(match.group(0).strip(" ()")) if match else None


def strip_club_code(player_name: str) -> str:
    """"Justin McInerney (SYD)" -> "Justin McInerney"."""
    return _CLUB_CODE.sub("", player_name).strip()


def _given_compatible(written: str, listed: str) -> bool:
    """Normalised given names that could be one person: one starts the other (Cam/Cameron, Josh P./Josh) or they share
    their first three letters (Lachie/Lachlan, Willie/William). Josh/Jack are different people."""
    return written.startswith(listed) or listed.startswith(written) or (
        len(written) >= 3 and len(listed) >= 3 and written[:3] == listed[:3])


def find_player(full_name: str, candidates: pd.DataFrame) -> str | None:
    """The AFL API player_id in `candidates` (columns player_id, given_name, surname) for a written full name.

    Tries, in order: the exact normalised full name; surname + first initial with compatible given names; the alias
    table. Returns None when no rule finds exactly one player.
    """
    target = normalise(full_name)
    given = candidates["given_name"].map(normalise)
    surname = candidates["surname"].map(normalise)
    ids = candidates["player_id"].to_numpy()

    def unique(mask) -> str | None:
        hits = ids[mask.to_numpy()]
        return hits[0] if len(hits) == 1 else None

    exact = unique(given + surname == target)
    if exact is not None:
        return exact
    initial = unique(pd.Series([target.endswith(s) and len(target) > len(s) and target[0] == g[:1]
                                and _given_compatible(target[:len(target) - len(s)], g)
                                for g, s in zip(given, surname)], index=candidates.index))
    if initial is not None:
        return initial
    alias = NAME_ALIASES.get(target)
    return unique(given + surname == alias) if alias else None
