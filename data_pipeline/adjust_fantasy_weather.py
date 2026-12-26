"""Wet-weather adjustment of next-game fantasy projections (fantasy_estimates.wet_expected_score).

For each estimate whose fixture has 5mm+ of rain at the ground on the day (fixture_weather: the forecast before the
game, observed after), the expected score with each stat scaled by fit_fantasy_wet.py's multipliers for its band.
Writes backtest rows (observed rain) and live rows still to start (forecast); a started live row keeps the value it had
at first bounce. If data/fantasy_wet.json is missing or not adopted, the column is cleared (the wet tag still shows).
The model's own expected_score is never changed.

Usage (from the repo root, data_pipeline venv active; after project_fantasy.py and load_weather.py):
    python data_pipeline/adjust_fantasy_weather.py
"""
import json
import sys
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from db.connection import connect
from db.weather import read_wet_candidates, write_wet_scores
from weather.wet import wet_scores

REPORT_PATH = Path(__file__).resolve().parent / "data" / "fantasy_wet.json"


def main() -> int:
    report = json.loads(REPORT_PATH.read_text()) if REPORT_PATH.exists() else None
    adopted = bool(report and report.get("adopted"))
    with closing(connect()) as conn:
        rows = read_wet_candidates(conn, datetime.now(timezone.utc))
        rows["wet"] = wet_scores(rows, report["multipliers"]) if adopted else [None] * len(rows)
        written = write_wet_scores(conn, rows)
    adjusted = rows["wet"].notna()
    if not adopted:
        print(f"Wet adjustment not adopted ({REPORT_PATH.name} {'missing' if report is None else 'TAG ONLY'}): "
              f"cleared {written} rows")
        return 0
    shift = (rows.loc[adjusted, "wet"].astype(float) - rows.loc[adjusted, "expected_score"]).mean() if adjusted.any() else 0
    by_source = rows[adjusted].groupby("source").size().to_dict()
    print(f"Wet adjustment: {int(adjusted.sum())} of {written} estimates in wet games {by_source}; mean shift {shift:+.2f} pts")
    return 0


if __name__ == "__main__":
    sys.exit(main())
