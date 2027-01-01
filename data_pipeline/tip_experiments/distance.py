"""How far a club travels to a ground: great circle from its home city. Pure."""
import math

MELBOURNE, GEELONG = (-37.820, 144.983), (-38.158, 144.354)
PERTH, ADELAIDE = (-31.951, 115.889), (-34.916, 138.596)
BRISBANE, GOLD_COAST, SYDNEY = (-27.486, 153.038), (-28.006, 153.367), (-33.892, 151.225)

HOMES: dict[str, tuple[float, float]] = {
    **dict.fromkeys(("Carlton", "Collingwood", "Essendon", "Footscray", "Hawthorn", "Melbourne", "North Melbourne",
                     "Richmond", "St Kilda"), MELBOURNE),
    "Geelong": GEELONG, "West Coast": PERTH, "Fremantle": PERTH, "Adelaide": ADELAIDE, "Port Adelaide": ADELAIDE,
    "Brisbane Lions": BRISBANE, "Gold Coast": GOLD_COAST, "Sydney": SYDNEY, "GWS": SYDNEY,
}

# Same centres as fetch_weather.R, plus the two grounds last used before 2012.
GROUNDS: dict[str, tuple[float, float]] = {
    "M.C.G.": (-37.820, 144.983), "Docklands": (-37.816, 144.948), "Kardinia Park": (-38.158, 144.354),
    "Princes Park": (-37.784, 144.962), "Eureka Stadium": (-37.540, 143.848),
    "Subiaco": (-31.944, 115.830), "Perth Stadium": (-31.951, 115.889), "W.A.C.A.": (-31.960, 115.880),
    "Hands Oval": (-33.330, 115.640),
    "Football Park": (-34.880, 138.497), "Adelaide Oval": (-34.916, 138.596), "Norwood Oval": (-34.921, 138.633),
    "Barossa Park": (-34.530, 138.950), "Summit Sports Park": (-35.080, 138.860),
    "Gabba": (-27.486, 153.038), "Carrara": (-28.006, 153.367), "Cazaly's Stadium": (-16.936, 145.749),
    "Riverway Stadium": (-19.316, 146.730),
    "S.C.G.": (-33.892, 151.225), "Sydney Showground": (-33.843, 151.068), "Stadium Australia": (-33.847, 151.063),
    "Blacktown": (-33.770, 150.860),
    "Manuka Oval": (-35.318, 149.135), "York Park": (-41.426, 147.139), "Bellerive Oval": (-42.877, 147.373),
    "Marrara Oval": (-12.399, 130.887), "Traeger Park": (-23.708, 133.873),
    "Jiangwan Stadium": (31.300, 121.510), "Wellington": (-41.273, 174.786),
}


def _km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def trip_km(team: str, venue: str) -> float:
    if team not in HOMES:
        raise ValueError(f"Unknown team {team!r}: add it to HOMES in tip_experiments/distance.py")
    if venue not in GROUNDS:
        raise ValueError(f"Unknown venue {venue!r}: add it to GROUNDS in tip_experiments/distance.py")
    return _km(HOMES[team], GROUNDS[venue])
