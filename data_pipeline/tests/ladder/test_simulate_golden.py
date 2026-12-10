"""sigma = 0 must reproduce the fixed-strength projections exactly (golden output captured before offsets existed).

Regenerate only if the fixed-strength simulation is meant to change:
    python -c "import sys; sys.path[:0] = ['.', 'tests/ladder']; import test_simulate_golden as g; g.write_golden()"
"""
import dataclasses
import json
from pathlib import Path

import numpy as np

from ladder.simulate import Remaining, simulate
from ladder.standings import Game

GOLDEN = Path(__file__).with_name("golden_simulate.json")
TEAMS = [f"Club {c}" for c in "ABCDEFGHIJKLMNOPQR"]   # 18 clubs, name order


def scenario():
    rng = np.random.default_rng(7)
    pairs = [(h, a) for i, h in enumerate(TEAMS) for a in TEAMS[i + 1:]]
    played = [Game(h, a, int(rng.integers(50, 120)), int(rng.integers(50, 120))) for h, a in pairs[:60]]
    remaining = [Remaining(h, a, float(rng.uniform(0.1, 0.9)), float(rng.normal(0, 20))) for h, a in pairs[60:]]
    return played, remaining


def projections(**kwargs):
    played, remaining = scenario()
    return simulate(played, remaining, TEAMS, 8, mean_total=170.0, simulations=3000, seed=11, **kwargs)


def snapshot(result) -> list[dict]:
    return [dataclasses.asdict(p) | {"positions": list(p.positions)} for p in result]


def write_golden() -> None:
    GOLDEN.write_text(json.dumps(snapshot(projections()), indent=1))


def test_sigma_zero_reproduces_the_fixed_strength_projection_exactly():
    assert snapshot(projections(sigma=0.0, slope=0.0)) == json.loads(GOLDEN.read_text())
