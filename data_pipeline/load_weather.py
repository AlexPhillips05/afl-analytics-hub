"""Link each fixture to its ground's weather on the day (fixture_weather): observed once the archive has the day,
else the latest forecast. Roofed grounds (Docklands) have no weather, so no row.

Usage (from the repo root, data_pipeline venv active; after fetch_weather.R and load_fixture.py):
    python data_pipeline/load_weather.py
"""
import sys
from contextlib import closing

from db.connection import connect
from db.weather import read_fixture_days, read_raw_weather, replace_fixture_weather
from weather.link import fixture_weather
from weather.wet import band


def main() -> int:
    with closing(connect()) as conn:
        raw = read_raw_weather(conn)
        if raw.empty:
            print("raw_venue_weather is empty. Run `Rscript data_pipeline/fetch_weather.R` first.", file=sys.stderr)
            return 1
        rows = fixture_weather(read_fixture_days(conn), raw)
        written = replace_fixture_weather(conn, rows)
    wet = rows["rain_mm"].map(band).notna().sum()
    print(f"Fixture weather: {written} fixtures ({(rows['kind'] == 'observed').sum()} observed, "
          f"{(rows['kind'] == 'forecast').sum()} forecast); {wet} at 5mm+")
    return 0


if __name__ == "__main__":
    sys.exit(main())
