import pandas as pd


def injured_out(*players, season=2025, day="2000-01-01"):
    """The injury list with each player out 1 week, and a table where that's a nil chance."""
    from fantasy_projection.injury_effect import InjuryInput, InjuryTable
    reports = pd.DataFrame({"season": season, "updated_date": pd.Timestamp(day), "player_id": list(players),
                            "team": "?", "kind": "weeks", "weeks_lo": pd.array([1] * len(players), dtype="Int64"),
                            "weeks_hi": pd.array([1] * len(players), dtype="Int64")})
    return InjuryInput(reports, InjuryTable({"weeks:out": 0.0, "weeks:after": 0.6}))
