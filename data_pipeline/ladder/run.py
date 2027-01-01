"""Project the latest fixtured season's ladder and finals and store them (used by project_ladder.py and
predict_round.py). Once the home-and-away games are done the finals chances carry on, week by week."""
from dataclasses import dataclass
from datetime import date, datetime

from db.ladder import (latest_fixture_season, mean_total, read_ladder_inputs, read_season_tips, replace_finals,
                       replace_projections)
from db.matches import read_matches
from elo.engine import EloEngine
from elo.tuned import TUNED_CONFIG
from ladder.calibration import MARGIN_SLOPE, SIGMA0, SIGMA_K, share_remaining, stage_sigma
from ladder.finals import FinalsChance
from ladder.finals_state import club_gaps, club_lineups, finals_inputs, weeks_played
from ladder.simulate import SIMULATIONS, Projection, simulate_season
from ladder.standings import finals_spots
from predictions.build import LIVE


@dataclass(frozen=True)
class LadderRun:
    season: int
    clubs: int
    remaining: int
    as_of: date | None
    after_round: int        # -1 before the season
    sigma: float            # per-club strength spread used (Elo points); 0 = fixed-strength
    top: list[Projection]   # the three clubs most likely to play finals
    flag: list[FinalsChance]   # the three most likely premiers


def project_season(conn, team_ids: dict[str, int], now: datetime) -> LadderRun | None:
    season = latest_fixture_season(conn)
    if season is None:
        return None
    inputs = read_ladder_inputs(conn, season)
    sigma = stage_sigma(share_remaining(len(inputs.played), len(inputs.remaining)), SIGMA0, SIGMA_K)
    matches = read_matches(conn)
    engine = EloEngine(TUNED_CONFIG)
    engine.process_matches(matches)
    played_finals = [m for m in matches if m.season == season and m.is_final]
    tips = read_season_tips(conn, season, LIVE)
    finals = finals_inputs(season, inputs.teams, club_gaps(engine, inputs.teams, season), club_lineups(tips),
                           None if inputs.remaining else inputs.after_round, tips, played_finals)
    projections, chances = simulate_season(
        inputs.played, inputs.remaining, inputs.teams, finals_spots(season), mean_total(conn, season), finals,
        sigma=sigma, slope=MARGIN_SLOPE)
    replace_projections(conn, season, projections, team_ids, inputs.as_of, SIMULATIONS, now,
                        inputs.after_round)
    replace_finals(conn, season, chances, team_ids, played_finals[-1].date if played_finals else inputs.as_of,
                   SIMULATIONS, now, inputs.after_round + weeks_played(season, played_finals))
    top = sorted(projections, key=lambda p: (-p.finals, -p.expected_points))[:3]
    flag = sorted(chances, key=lambda c: -c.premier)[:3]
    return LadderRun(season, len(projections), len(inputs.remaining), inputs.as_of, inputs.after_round, sigma, top,
                     flag)


def describe(run: LadderRun | None) -> str:
    if run is None:
        return "Ladder: no fixtures, nothing to project"
    after = f"round {run.after_round}" if run.after_round >= 0 else "pre-season"
    leaders = ", ".join(f"{p.team} {p.finals:.0%}" for p in run.top)
    flag = ", ".join(f"{c.team} {c.premier:.0%}" for c in run.flag)
    return (f"Ladder {run.season}: {SIMULATIONS:,} simulations of {run.remaining} remaining games for {run.clubs} "
            f"clubs, strength spread ±{run.sigma:.0f} Elo (after {after}; results to {run.as_of or 'none yet'}); "
            f"most likely finalists: {leaders}; premiers: {flag}")
