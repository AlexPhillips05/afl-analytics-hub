"""Fitted season-projection settings: the availability model, sigma and the age curve (joblib files)."""
from dataclasses import dataclass, field, replace
from pathlib import Path

import joblib

from fantasy_projection.aging import AgeCurve
from fantasy_projection.availability import AvailabilityModel
from fantasy_projection.in_season import InSeason, InSeasonBlend
from fantasy_projection.new_players import NewPlayerBlend, Settings
from fantasy_projection.season_model import SeasonBlend

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
FIT_PATH = DATA_DIR / "fantasy_projection_fit.joblib"     # fitted on <= 2021: used by the replay
LIVE_PATH = DATA_DIR / "fantasy_projection_live.joblib"   # availability refitted on every season: used live
BETWEEN_PATH = DATA_DIR / "fantasy_between.joblib"        # exists only if fit_fantasy_between.py kept a part


@dataclass
class Calibration:
    availability: AvailabilityModel
    sigma: float
    age_curve: AgeCurve
    fitted_on: str
    report: dict = field(default_factory=dict)
    tau: float = 0.0          # availability offset (spec 4); pickles from before it have none (getattr default 0)
    injury_table: object = None   # injury_effect.InjuryTable (spec 4); None: the injury list isn't used
    development: object = None    # development.Development (spec 5); None: the age curve is used
    between: object = None        # between.BetweenSeason; None: not fitted or not adopted
    level: bool = False          # level.py's step (2026-12-30 spec, part 1); older files lack both flags
    low_minutes: bool = False    # low_minutes.py's half weight (part 3)
    season_model: bool = False   # season_model.py blended in (2026-12-31 spec)
    new_players: Settings | None = None  # new_players.py (2027-01-01 Classic spec); None: not fitted or not adopted
    new_players_next: bool = False       # ... used for next-game projections too
    in_season: InSeason | None = None        # in_season.py, season averages (2027-01-02 spec); None: not adopted
    in_season_next: InSeason | None = None   # ... next-game projections
    next_weight: float = 0.0     # same spec, candidate B: tested and not adopted, nothing reads it
    after_sheet: bool = False    # chances after a team sheet (after_sheet.py)


def adjustment(cal: Calibration):
    """The player adjustment to apply: the between-season correction when the fit adopted one, else the development
    adjustment, else the age curve; then the season model's blend, the new-player model's and the in-season step when
    adopted. All have for_players(players) -> multipliers. Older pickles lack all but the age curve."""
    inner = getattr(cal, "between", None) or getattr(cal, "development", None) or cal.age_curve
    inner = SeasonBlend(inner) if getattr(cal, "season_model", False) else inner
    new = getattr(cal, "new_players", None)
    inner = NewPlayerBlend(inner, new.k_average) if new else inner
    return with_in_season(inner, getattr(cal, "in_season", None))


def with_in_season(adjust, settings: InSeason | None):
    """`adjust` with the in-season step last, when there is one."""
    return InSeasonBlend(adjust, settings) if settings else adjust


def load_between(which: str, curve: AgeCurve, path: Path = BETWEEN_PATH):
    """The adopted between-season correction ("replay": fitted to 2021, "live": on every season) on `curve`; None when
    no part was kept."""
    return replace(joblib.load(path)[which], curve=curve) if path.exists() else None


def save(cal: Calibration, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(cal, path)


def load(path: Path) -> Calibration:
    if not path.exists():
        raise FileNotFoundError(f"{path} not found: run data_pipeline/replay_fantasy_season.py --fit, then the replay")
    return joblib.load(path)
