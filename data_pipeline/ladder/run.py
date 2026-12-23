"""Project the latest fixtured season's ladder and store it (used by project_ladder.py and predict_round.py)."""
from dataclasses import dataclass
from datetime import date, datetime

from db.ladder import latest_fixture_season, mean_total, read_ladder_inputs, replace_projections
from ladder.calibration import MARGIN_SLOPE, SIGMA0, SIGMA_K, share_remaining, stage_sigma
from ladder.simulate import SIMULATIONS, Projection, simulate
from ladder.standings import finals_spots


@dataclass(frozen=True)
class LadderRun:
    season: int
    clubs: int
    remaining: int
    as_of: date | None
    after_round: int        # -1 before the season
    sigma: float            # per-club strength spread used (Elo points); 0 = fixed-strength
    top: list[Projection]   # the three clubs most likely to play finals


def project_season(conn, team_ids: dict[str, int], now: datetime) -> LadderRun | None:
    season = latest_fixture_season(conn)
    if season is None:
        return None
    inputs = read_ladder_inputs(conn, season)
    sigma = stage_sigma(share_remaining(len(inputs.played), len(inputs.remaining)), SIGMA0, SIGMA_K)
    projections = simulate(inputs.played, inputs.remaining, inputs.teams, finals_spots(season),
                           mean_total(conn, season), sigma=sigma, slope=MARGIN_SLOPE)
    replace_projections(conn, season, projections, team_ids, inputs.as_of, SIMULATIONS, now,
                        inputs.after_round)
    top = sorted(projections, key=lambda p: (-p.finals, -p.expected_points))[:3]
    return LadderRun(season, len(projections), len(inputs.remaining), inputs.as_of, inputs.after_round, sigma, top)


def describe(run: LadderRun | None) -> str:
    if run is None:
        return "Ladder: no fixtures, nothing to project"
    after = f"round {run.after_round}" if run.after_round >= 0 else "pre-season"
    leaders = ", ".join(f"{p.team} {p.finals:.0%}" for p in run.top)
    return (f"Ladder {run.season}: {SIMULATIONS:,} simulations of {run.remaining} remaining games for {run.clubs} "
            f"clubs, strength spread ±{run.sigma:.0f} Elo (after {after}; results to {run.as_of or 'none yet'}); "
            f"most likely finalists: {leaders}")
