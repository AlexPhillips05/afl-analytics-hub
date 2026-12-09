"""AFL API names (fitzRoy::fetch_fixture) -> the AFL Tables names used everywhere else (keys of elo/venues.py)."""
from elo.venues import TEAM_STATE, VENUE_STATE

AFL_API_TEAMS: dict[str, str] = {
    "Adelaide Crows": "Adelaide",
    "Brisbane Lions": "Brisbane Lions",
    "Carlton": "Carlton",
    "Collingwood": "Collingwood",
    "Essendon": "Essendon",
    "Fremantle": "Fremantle",
    "GWS GIANTS": "GWS",
    "Geelong Cats": "Geelong",
    "Gold Coast SUNS": "Gold Coast",
    "Hawthorn": "Hawthorn",
    "Melbourne": "Melbourne",
    "North Melbourne": "North Melbourne",
    "Port Adelaide": "Port Adelaide",
    "Richmond": "Richmond",
    "St Kilda": "St Kilda",
    "Sydney Swans": "Sydney",
    "West Coast Eagles": "West Coast",
    "Western Bulldogs": "Footscray",
}

# Sponsor names change: when a ground is renamed, add the new AFL API name here (the AFL Tables name stays put).
AFL_API_VENUES: dict[str, str] = {
    "ANZ Stadium": "Stadium Australia",
    "Adelaide Hills": "Summit Sports Park",
    "Adelaide Oval": "Adelaide Oval",
    "Barossa Park": "Barossa Park",
    "Cazalys Stadium": "Cazaly's Stadium",
    "Corroboree Group Oval Manuka": "Manuka Oval",
    "ENGIE Stadium": "Sydney Showground",
    "GMHBA Stadium": "Kardinia Park",
    "Gabba": "Gabba",
    "Hands Oval": "Hands Oval",
    "MCG": "M.C.G.",
    "Mars Stadium": "Eureka Stadium",
    "Marvel Stadium": "Docklands",
    "Ninja Stadium": "Bellerive Oval",
    "Norwood Oval": "Norwood Oval",
    "Optus Stadium": "Perth Stadium",
    "People First Stadium": "Carrara",
    "SCG": "S.C.G.",
    "TIO Stadium": "Marrara Oval",
    "TIO Traeger Park": "Traeger Park",
    "UTAS Stadium": "York Park",
}

TBC_VENUE = "To Be Confirmed"


def map_team(name: str) -> str:
    try:
        return AFL_API_TEAMS[name]
    except KeyError:
        raise ValueError(f"Unknown AFL API team {name!r}: add it to fixture/names.py (and elo/venues.py if new)") from None


def map_venue(name: str) -> str | None:
    """AFL Tables venue name, or None while the ground is still to be confirmed."""
    if name == TBC_VENUE:
        return None
    try:
        return AFL_API_VENUES[name]
    except KeyError:
        raise ValueError(f"Unknown AFL API venue {name!r}: add it to fixture/names.py (and elo/venues.py if new)") from None


def _check_targets() -> None:
    """Every mapped name must exist in elo/venues.py; a typo here would only surface at load time otherwise."""
    bad = [t for t in AFL_API_TEAMS.values() if t not in TEAM_STATE] + \
          [v for v in AFL_API_VENUES.values() if v not in VENUE_STATE]
    if bad:
        raise ValueError(f"fixture/names.py maps to names missing from elo/venues.py: {bad}")


_check_targets()
