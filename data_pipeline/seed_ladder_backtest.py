"""Reconstructed ladder projections at every round of 2022-2026 (source 'backtest') -> ladder_projections.

Each checkpoint (pre-season, then after each home-and-away round) projects the rest of the season from Stage A Elo
frozen at that point (STAGE_A_CONFIG: no setting has seen 2022+), the Stage A margin line, and the adopted strength
spread (ladder/calibration.py). No lineups: past expected lineups can't be rebuilt. This re-scores no fitted number,
so it is not a holdout look. Replaces every backtest row.

Usage (from the repo root, data_pipeline venv active; after load_matches.py; a few minutes):
    python data_pipeline/seed_ladder_backtest.py
"""
import sys
import time
from contextlib import closing
from datetime import date, datetime, timezone

from calibrate_ladder import stage_a_margin
from db.connection import connect
from db.ladder import replace_backtest_projections
from db.matches import read_matches
from db.reference import sync_reference_data
from elo.models import MatchResult
from elo.tuned import STAGE_A_CONFIG
from ladder.backtest import MarginLine, backtest_checkpoints, mean_totals
from ladder.calibration import SIGMA0, SIGMA_K, stage_sigma
from ladder.simulate import SIMULATIONS, Projection, simulate
from ladder.standings import finals_spots

SEASONS = list(range(2022, 2027))


def backtest_runs(matches: list[MatchResult], margin: MarginLine, seasons=SEASONS,
                  simulations: int = SIMULATIONS) -> list[tuple[int, int, date | None, list[Projection]]]:
    """(season, after_round, as_of, projections) for every checkpoint of `seasons`; -1 = pre-season."""
    checkpoints = backtest_checkpoints(matches, STAGE_A_CONFIG, set(seasons), margin)
    totals = mean_totals(matches)
    runs = []
    for season in sorted(checkpoints):
        for cp in checkpoints[season]:
            projections = simulate(cp.played, cp.remaining, cp.teams, finals_spots(season), totals[season - 1],
                                   simulations=simulations, sigma=stage_sigma(cp.share_remaining, SIGMA0, SIGMA_K),
                                   slope=margin.elo_coef)
            runs.append((season, -1 if cp.after_round is None else cp.after_round, cp.as_of, projections))
    return runs


def main() -> int:
    started = time.time()
    with closing(connect()) as conn:
        matches = read_matches(conn)
        team_ids, _ = sync_reference_data(conn)
        runs = backtest_runs(matches, stage_a_margin(matches))
        written = replace_backtest_projections(conn, runs, team_ids, SIMULATIONS, datetime.now(timezone.utc))
    per_season = {s: sum(1 for x in runs if x[0] == s) for s in SEASONS}
    print(f"Backtest ladder: {written} rows, checkpoints per season {per_season} ({time.time() - started:.0f}s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
