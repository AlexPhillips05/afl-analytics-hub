"""Wet-weather adjustment for next-game fantasy projections: fit on 2012-2021, one check on the 2022-2026 backtest.

Fit: per-stat multipliers by rain band (wet 5-15mm, very wet 15mm+ on the day at the ground; observed archive weather)
from game totals over their season's average game, 2012-2021 (2020 left out: 16-minute quarters). Roofed grounds count
in the season averages only.

Check (set before it was run, 2026-12-25): on the 2022-2026 backtest next-game estimates (the holdout fantasy model's),
wet player-games at open-air grounds (observed rain), the adjusted expected score must lower the absolute error with
z <= -2 (paired per player-game, standard error clustered by game). Pass -> adopted (This round shows the adjusted
figures on wet games); fail -> the wet tag only. Wet look 1 on 2022-2026 (an earlier scratch analysis, 2026-12-25,
looked at the backtest's mark and tackle bias in wet games, which this check now scores formally).

Writes data/fantasy_wet.json.

Usage (from the repo root, data_pipeline venv active; after fetch_weather.R, load_weather.py, seed_fantasy_backtest.py):
    python data_pipeline/fit_fantasy_wet.py
"""
import json
import sys
from contextlib import closing
from datetime import date
from pathlib import Path

import pandas as pd

from db.connection import connect
from db.weather import read_match_weather
from fantasy.scoring import STATS
from weather.wet import BANDS, adjusted_score, band, clustered_paired, fit_multipliers

DATA = Path(__file__).resolve().parent / "data"
REPORT_PATH = DATA / "fantasy_wet.json"
FIT_SEASONS = [s for s in range(2012, 2022) if s != 2020]
CHECK_SEASONS = list(range(2022, 2027))
MIN_Z = -2.0
# Looks 2 and 3 (2026-12-28): the same check on backtest rows from the retrained models (teammate absences, then rucks)
WET_LOOKS = 3


def game_totals(conn) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(f"SELECT match_id, {', '.join(f'sum({s})' for s in STATS)} FROM player_matches GROUP BY match_id")
        return pd.DataFrame(cur.fetchall(), columns=["match_id", *STATS])


def backtest_rows(conn) -> pd.DataFrame:
    """2022-2026 backtest next-game estimates with what each player scored, and the fixture's observed rain."""
    with conn.cursor() as cur:
        cur.execute(f"""
            SELECT e.fixture_id, e.player_id, f.season, e.expected_score, pm.fantasy_points, w.rain_mm,
                   {', '.join(f'e.{s}' for s in STATS)}
            FROM fantasy_estimates e
            JOIN fixtures f ON f.id = e.fixture_id
            JOIN player_matches pm ON pm.match_id = f.match_id AND pm.player_id = e.player_id
            LEFT JOIN fixture_weather w ON w.fixture_id = f.id AND w.kind = 'observed'
            WHERE e.source = 'backtest' AND f.season = ANY(%s)
        """, (CHECK_SEASONS,))
        return pd.DataFrame(cur.fetchall(), columns=["fixture_id", "player_id", "season", "expected", "actual",
                                                     "rain_mm", *STATS])


def main() -> int:
    with closing(connect()) as conn:
        games = read_match_weather(conn, min(FIT_SEASONS)).merge(game_totals(conn), on="match_id")
        rows = backtest_rows(conn)
    fit_games = games[games["season"].isin(FIT_SEASONS)]
    if fit_games["rain_mm"].notna().sum() == 0 or rows.empty:
        print("No weather or backtest rows: run fetch_weather.R, load_weather.py and seed_fantasy_backtest.py first",
              file=sys.stderr)
        return 1
    mult = fit_multipliers(fit_games, STATS)

    rows["band"] = rows["rain_mm"].astype(float).map(band)
    wet = rows[rows["band"].notna()].copy()
    wet["adjusted"] = [adjusted_score(r.expected, {s: getattr(r, s) for s in STATS}, mult[r.band])
                       for r in wet.itertuples()]
    wet["diff"] = (wet["adjusted"] - wet["actual"]).abs() - (wet["expected"] - wet["actual"]).abs()
    gate = clustered_paired(wet.rename(columns={"fixture_id": "cluster"})[["cluster", "diff"]])
    adopted = bool(gate["z"] <= MIN_Z)

    # Placebo (information, not the rule): dry open-air games given the wet multipliers. The backtest projects a
    # little high everywhere, so any downward shift helps some; the wet games' gain beyond this is the rain's.
    dry = rows[rows["rain_mm"].notna() & rows["band"].isna()].copy()
    dry["adjusted"] = [adjusted_score(r.expected, {s: getattr(r, s) for s in STATS}, mult["wet"]) for r in dry.itertuples()]
    dry["diff"] = (dry["adjusted"] - dry["actual"]).abs() - (dry["expected"] - dry["actual"]).abs()
    placebo = clustered_paired(dry.rename(columns={"fixture_id": "cluster"})[["cluster", "diff"]])

    report = {
        "date": date.today().isoformat(), "fit_seasons": FIT_SEASONS, "check_seasons": CHECK_SEASONS,
        "wet_looks": WET_LOOKS, "bands_mm": {"wet": 5.0, "very_wet": 15.0},
        "multipliers": {b: mult[b] for b in BANDS}, "fit_games": mult["counts"],
        "check": {
            "wet_player_games": int(len(wet)), "wet_games": int(wet["fixture_id"].nunique()),
            "mae_model": float((wet["expected"] - wet["actual"]).abs().mean()),
            "mae_adjusted": float((wet["adjusted"] - wet["actual"]).abs().mean()),
            "bias_model": float((wet["actual"] - wet["expected"]).mean()),
            "bias_adjusted": float((wet["actual"] - wet["adjusted"]).mean()),
            "mean_abs_shift": float((wet["adjusted"] - wet["expected"]).abs().mean()),
            "paired": gate,
            "placebo_dry_games_wet_multipliers": placebo,
        },
        "min_z": MIN_Z, "adopted": adopted, "verdict": "ADOPT" if adopted else "TAG ONLY",
    }
    DATA.mkdir(exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2))

    for b in BANDS:
        line = ", ".join(f"{s} {mult[b][s]:.3f}" for s in STATS)
        print(f"{b} ({mult['counts'][b]} games 2012-2021): {line}")
    c = report["check"]
    print(f"Check 2022-2026: {c['wet_player_games']} wet player-games in {c['wet_games']} games; "
          f"MAE {c['mae_model']:.3f} -> {c['mae_adjusted']:.3f} (diff {gate['mean']:+.3f}, SE {gate['se']:.3f}, "
          f"z {gate['z']:.2f}); bias {c['bias_model']:+.2f} -> {c['bias_adjusted']:+.2f}; "
          f"mean shift {c['mean_abs_shift']:.2f} pts -> {report['verdict']}")
    print(f"Placebo (dry open-air games, wet multipliers): diff {placebo['mean']:+.3f} (SE {placebo['se']:.3f}, "
          f"{placebo['n']} player-games)")
    print(f"Report: {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
