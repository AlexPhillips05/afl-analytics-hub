"""Predicted total and margin range for stored tips. A missing model or any failure gives no scores, never no tips."""
import dataclasses
import sys
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path

from elo.models import MatchResult
from predictions.build import Prediction
from scores.artifact import ScoreSettings, ScoresModel, load
from scores.totals import Totals
from weather.wet import band

Scores = tuple[float | None, float | None, float | None]      # total, margin spread, points taken off for rain

MODEL_PATH = Path(__file__).resolve().parent.parent / "data" / "scores_model.joblib"


def rain_or_none(read: Callable[[], Mapping[str, float]]) -> Mapping[str, float]:
    """Rain by fixture, or none at all (with a warning) when it can't be read: the scores are stored without it."""
    try:
        return read()
    except Exception as error:   # noqa: BLE001 - weather must never block the scores
        print(f"WARNING: predicted scores stored without rain: {type(error).__name__}: {error}", file=sys.stderr)
        return {}


class ScoreFiller:
    """(total, margin spread) per game; None for a part that isn't in use. `with_rain` then allows for the weather."""

    def __init__(self, settings: ScoreSettings, matches: Sequence[MatchResult]):
        self.settings = settings
        self._totals = Totals(settings.totals, matches) if settings.totals else None

    def _with_spread(self, total: float | None) -> tuple[float | None, float | None]:
        s = self.settings
        if s.width_per_total is not None:
            return total, None if total is None else s.width_per_total * total
        return total, s.half_width

    def with_rain(self, pair: tuple[float | None, float | None], rain_mm: float | None) -> Scores:
        """The pair with a wet game's cut taken off the total, and the points that took. The range never changes."""
        total, spread = pair
        cut = (self.settings.rain or {}).get(band(rain_mm), 0.0)
        if total is None or not cut:
            return total, spread, None
        return total * (1 - cut), spread, total * cut

    def upcoming(self, home: str, away: str, venue: str | None, season: int) -> tuple[float | None, float | None]:
        if self._totals is None:
            return self._with_spread(None)
        return self._with_spread(self._totals.predict(home, away, venue, season, ground=self.settings.ground))

    def played(self) -> dict[str, tuple[float | None, float | None]]:
        """match_id -> values as of before each processed match ({} without totals: use `upcoming`'s spread)."""
        if self._totals is None:
            return {}
        f = self._totals.frame
        total = f["total"] + (f["ground"] if self.settings.ground else 0.0)
        return {m: self._with_spread(float(t)) for m, t in zip(f["match_id"], total)}


def add_scores(predictions: list[Prediction], fill: Callable[[ScoresModel], list[Scores]],
               path: Path = MODEL_PATH) -> list[Prediction]:
    """`predictions` with the total, spread and rain from `fill(model)` (one set per prediction). Unchanged, with a warning on
    stderr, when the model file is missing or anything fails: the tips must still be stored."""
    try:
        scores = fill(load(path))
        return [dataclasses.replace(p, pred_total=t, margin_spread=s, rain_points=r)
                for p, (t, s, r) in zip(predictions, scores, strict=True)]
    except Exception as error:   # noqa: BLE001 - scores must never block the tips
        print(f"WARNING: tips stored without predicted scores: {type(error).__name__}: {error}", file=sys.stderr)
        return predictions
