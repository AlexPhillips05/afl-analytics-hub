"""Fitted season-projection settings: the availability model, sigma and the age curve (joblib files)."""
from dataclasses import dataclass, field
from pathlib import Path

import joblib

from fantasy_projection.aging import AgeCurve
from fantasy_projection.availability import AvailabilityModel

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
FIT_PATH = DATA_DIR / "fantasy_projection_fit.joblib"     # fitted on <= 2021: used by the replay
LIVE_PATH = DATA_DIR / "fantasy_projection_live.joblib"   # availability refitted on every season: used live


@dataclass
class Calibration:
    availability: AvailabilityModel
    sigma: float
    age_curve: AgeCurve
    fitted_on: str
    report: dict = field(default_factory=dict)


def save(cal: Calibration, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(cal, path)


def load(path: Path) -> Calibration:
    if not path.exists():
        raise FileNotFoundError(f"{path} not found: run data_pipeline/replay_fantasy_season.py --fit, then the replay")
    return joblib.load(path)
