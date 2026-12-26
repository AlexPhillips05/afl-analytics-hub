"""Reconstructed ladder projections at every round of 2022-2026 (source 'backtest') -> ladder_projections.

Each checkpoint (pre-season, then after each home-and-away round) projects the rest of the season from Stage A Elo
frozen at that point (STAGE_A_CONFIG: no setting has seen 2022+), the Stage A margin line, and the adopted strength
spread (ladder/calibration.py), with each remaining game shifted by the lineups it could have expected then, as the
live ladder's tips are: the next round's sides that played (its team sheets), later games from the fantasy replay's
chances of playing at that checkpoint, centred per round, at the lineup model's holdout beta (fitted 2013-2021; see
ladder/lineup_checkpoints.py and calibrate_ladder_lineups.py). --no-lineups gives the plain Elo replay. This re-scores
no fitted number, so it is not a holdout look. Replaces every backtest row.

Needs player_matches (load_player_matches.py), the fantasy backtest season rows (replay_fantasy_season.py) and
data/lineup_model.joblib (train_lineup.py).

Usage (from the repo root, data_pipeline venv active; after load_matches.py; a few minutes):
    python data_pipeline/seed_ladder_backtest.py [--no-lineups]
"""
import sys
import time
from collections import Counter
from collections.abc import Callable
from contextlib import closing
from datetime import date, datetime, timezone

from calibrate_ladder import stage_a_margin
from db.connection import connect
from db.ladder import replace_backtest_projections
from db.matches import read_matches
from db.reference import sync_reference_data
from elo.models import MatchResult
from elo.tuned import STAGE_A_CONFIG
from ladder.backtest import Checkpoint, MarginLine, backtest_checkpoints, mean_totals
from ladder.calibration import SIGMA0, SIGMA_K, stage_sigma
from ladder.simulate import SIMULATIONS, Projection, simulate
from ladder.standings import finals_spots

SEASONS = list(range(2022, 2027))


def backtest_runs(matches: list[MatchResult], margin: MarginLine, seasons=SEASONS, simulations: int = SIMULATIONS,
                  lineups: Callable[[Checkpoint], Checkpoint] | None = None,
                  ) -> list[tuple[int, int, date | None, list[Projection]]]:
    """(season, after_round, as_of, projections) for every checkpoint of `seasons`; -1 = pre-season. `lineups`, when
    given, shifts each checkpoint's remaining games before it is simulated."""
    checkpoints = backtest_checkpoints(matches, STAGE_A_CONFIG, set(seasons), margin)
    totals = mean_totals(matches)
    runs = []
    for season in sorted(checkpoints):
        for cp in checkpoints[season]:
            if lineups is not None:
                cp = lineups(cp)
            projections = simulate(cp.played, cp.remaining, cp.teams, finals_spots(season), totals[season - 1],
                                   simulations=simulations, sigma=stage_sigma(cp.share_remaining, SIGMA0, SIGMA_K),
                                   slope=margin.elo_coef)
            runs.append((season, -1 if cp.after_round is None else cp.after_round, cp.as_of, projections))
    return runs


def lineup_shift(conn, margin: MarginLine) -> tuple[Callable[[Checkpoint], Checkpoint], Counter]:
    """The checkpoint transform with each game's lineup adjustment, and a running count of sides by source."""
    from calibrate_ladder_lineups import lineup_checkpoint
    from db.ladder import read_fantasy_backtest_rows
    from db.player_matches import read_player_matches
    from lineups.model import load as load_lineup_model
    from lineups.run import LINEUP_PATH, VALUE_FIRST

    games = read_player_matches(conn)
    games = games[games["season"] >= VALUE_FIRST].reset_index(drop=True)
    fantasy = read_fantasy_backtest_rows(conn, SEASONS)
    if games.empty or fantasy.empty:
        raise SystemExit("seed_ladder_backtest: lineups need player_matches and the fantasy backtest season rows "
                         "(or run with --no-lineups)")
    model = load_lineup_model(LINEUP_PATH)
    counts: Counter = Counter()

    def shift(cp: Checkpoint) -> Checkpoint:
        new, c = lineup_checkpoint(cp, games, fantasy, model, margin)
        counts.update(c)
        return new

    print(f"Lineups: holdout beta {model.holdout_beta:.3f}")
    return shift, counts


def main(argv: list[str]) -> int:
    started = time.time()
    with closing(connect()) as conn:
        matches = read_matches(conn)
        team_ids, _ = sync_reference_data(conn)
        margin = stage_a_margin(matches)
        shift, counts = (None, Counter()) if "--no-lineups" in argv else lineup_shift(conn, margin)
        runs = backtest_runs(matches, margin, lineups=shift)
        written = replace_backtest_projections(conn, runs, team_ids, SIMULATIONS, datetime.now(timezone.utc))
    per_season = {s: sum(1 for x in runs if x[0] == s) for s in SEASONS}
    print(f"Backtest ladder: {written} rows, checkpoints per season {per_season} ({time.time() - started:.0f}s)")
    if counts:
        print(f"Sides by source: {dict(counts)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
