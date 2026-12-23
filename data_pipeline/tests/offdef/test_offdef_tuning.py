import pytest

from elo.models import MatchResult
from offdef.config import OffDefConfig
from offdef.engine import OffDefEngine
from offdef.tuning import GRIDS_A, GRIDS_B, margin_mae, tune, with_setting


def _season(year):
    teams = ["A", "B", "C", "D"]
    out = []
    for r in range(1, 7):
        for i in range(0, 4, 2):
            h, a = teams[(i + r) % 4], teams[(i + r + 1) % 4]
            strong = h == "A"
            out.append(MatchResult(season=year, round_number=r, is_final=False, home_team=h, away_team=a,
                                   home_goals=16 if strong else 10, home_behinds=10,
                                   away_goals=8 if strong else 11, away_behinds=9, match_id=f"{year}-{r}-{i}"))
    return out


MATCHES = [m for y in (2010, 2011, 2012) for m in _season(y)]


def test_grids_include_the_tier0_defaults():
    cfg = OffDefConfig()
    for name, grid in GRIDS_A.items():
        assert getattr(cfg, name) in grid, name
    assert set(GRIDS_B) == set(GRIDS_A) | {"w_i50"}


def test_with_setting_changes_one_field():
    assert with_setting(OffDefConfig(), "k_late", 0.2).k_late == 0.2


def test_margin_mae_on_scored_games():
    h = OffDefEngine().process_matches(MATCHES)
    expected = (h["od_margin"] - (h["home_score"] - h["away_score"])).abs().mean()
    assert margin_mae(h, 2010, 2012) == pytest.approx(expected)


def test_tune_does_not_get_worse_than_the_start():
    start = OffDefConfig()
    start_mae = margin_mae(OffDefEngine(start).process_matches(MATCHES), 2011, 2012)
    small = {"k_late": (0.02, 0.1, 0.3), "carryover": (0.4, 0.7, 0.95)}
    result = tune(MATCHES, None, start, small, 2011, 2012)
    assert -result.best_score <= start_mae + 1e-12


def test_tune_skips_weights_that_sum_past_one():
    start = OffDefConfig(w_shots=0.9, w_i50=0.0)
    stats = {m.match_id: (50.0, 50.0) for m in MATCHES}
    result = tune(MATCHES, stats, start, {"w_i50": (0.0, 0.2)}, 2011, 2012)
    assert result.best_config.w_i50 == 0.0
