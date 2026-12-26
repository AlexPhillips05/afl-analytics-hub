"""Each fixture's weather from the raw daily rows: observed once the archive has the day, else the forecast. Pure."""
import pandas as pd

COLUMNS = ["fixture_id", "kind", "rain_mm", "wind_kmh"]


def fixture_weather(fixtures: pd.DataFrame, raw: pd.DataFrame) -> pd.DataFrame:
    """fixtures (fixture_id, venue, local_date) x raw_venue_weather rows (venue, date, kind, rain_mm, wind_kmh) ->
    one row per fixture with weather. A fixture with no row for its ground and day (a roof, or no data) is left out."""
    if fixtures.empty or raw.empty:
        return pd.DataFrame(columns=COLUMNS)
    ranked = raw.assign(order=(raw["kind"] != "observed").astype(int)).sort_values("order")
    best = ranked.drop_duplicates(["venue", "date"], keep="first")
    merged = fixtures.merge(best, left_on=["venue", "local_date"], right_on=["venue", "date"], how="inner")
    return merged.sort_values("fixture_id")[COLUMNS].reset_index(drop=True)
