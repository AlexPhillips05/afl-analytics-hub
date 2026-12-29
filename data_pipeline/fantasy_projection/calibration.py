"""Fitted season-projection settings: the availability model, sigma and the age curve (joblib files)."""
from dataclasses import dataclass, field, replace
from pathlib import Path

import joblib

from fantasy_projection.aging import AgeCurve
from fantasy_projection.availability import AvailabilityModel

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


def adjustment(cal: Calibration):
    """The player adjustment to apply: the between-season correction when the fit adopted one, else the development
    adjustment, else the age curve. All have for_players(players) -> multipliers. Older pickles lack the first two."""
    return getattr(cal, "between", None) or getattr(cal, "development", None) or cal.age_curve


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
