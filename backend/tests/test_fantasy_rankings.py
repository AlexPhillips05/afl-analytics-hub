import json
from pathlib import Path

import pytest

from app.fantasy import points_per_round, vorp


def test_points_per_round():
    assert points_per_round(100.0, 10.0, 20, 95.0) == 50.0
    assert points_per_round(None, 0.0, 20, 95.0) == 0.0
    assert points_per_round(100.0, 0.0, 0, 95.0) == 95.0       # season over: the season average


def test_vorp_replacement_by_position():
    players = [("m1", 100, ["MID"]), ("m2", 90, ["MID"]), ("m3", 80, ["MID"]), ("d1", 70, ["DEF"]),
               ("d2", 50, ["DEF"]), ("r1", 85, ["RUC"]), ("r2", 40, ["RUC"]), ("f1", 60, ["FWD"]),
               ("f2", 55, ["FWD"])]
    v = vorp(players, league_size=1, starters={"DEF": 1, "MID": 2, "RUC": 1, "FWD": 1}, bench=0)
    assert v["m1"] == (pytest.approx(20.0), "MID")      # MID replacement: m3 (80)
    assert v["d1"] == (pytest.approx(20.0), "DEF")      # DEF replacement: d2 (50)
    assert v["r1"] == (pytest.approx(45.0), "RUC")
    assert v["m3"][0] == pytest.approx(0.0)


def test_bench_lowers_replacement_and_multi_position():
    players = [("m1", 100, ["MID"]), ("x", 95, ["MID", "FWD"]), ("m2", 90, ["MID"]), ("f1", 60, ["FWD"]),
               ("f2", 50, ["FWD"]), ("f3", 45, ["FWD"])]
    starters = {"DEF": 1, "MID": 1, "RUC": 1, "FWD": 1}
    # No bench: m1 takes MID; x's only open slot is FWD; m2, f1, f2, f3 unrostered -> MID repl 90, FWD repl 60.
    no_bench = vorp(players, league_size=1, starters=starters, bench=0)
    assert no_bench["m1"] == (pytest.approx(10.0), "MID")           # 100 - 90
    assert no_bench["x"] == (pytest.approx(35.0), "FWD")            # max(95 - 90 MID, 95 - 60 FWD) = 35 at FWD
    # Bench 1: m2 (best left) is benched -> no unrostered MID (repl 0); FWD repl still f1 (60).
    bench = vorp(players, league_size=1, starters=starters, bench=1)
    assert bench["m1"] == (pytest.approx(100.0), "MID")             # 100 - 0
    assert bench["x"] == (pytest.approx(95.0), "MID")               # max(95 - 0 MID, 95 - 60 FWD) = 95 at MID
    assert bench["f1"][0] == pytest.approx(0.0)                     # 60 - 60


def test_flex_slot_takes_best_leftover_and_lowers_replacement():
    players = [("x", 95, []), ("m1", 100, ["MID"]), ("m2", 90, ["MID"]), ("m3", 80, ["MID"]), ("d1", 70, ["DEF"]),
               ("r1", 60, ["RUC"]), ("f1", 50, ["FWD"]), ("f2", 40, ["FWD"])]
    starters = {"DEF": 1, "MID": 1, "RUC": 1, "FWD": 1}
    plain = vorp(players, league_size=1, starters=starters, bench=0)
    assert plain["m1"] == (pytest.approx(10.0), "MID")              # MID replacement m2 (90)
    flex = vorp(players, league_size=1, starters={**starters, "FLEX": 1}, bench=0)
    assert flex["m1"] == (pytest.approx(20.0), "MID")                # m2 takes FLEX: MID replacement m3 (80)
    assert flex["m2"][0] == pytest.approx(10.0)
    assert flex["x"] == (0.0, None)                                  # no positions: never takes FLEX
    assert flex["f1"][0] == pytest.approx(10.0)                      # FWD replacement f2 (40) unchanged


VORP_CASES = json.loads((Path(__file__).parent / "fixtures" / "vorp_cases.json").read_text())


@pytest.mark.parametrize("case", VORP_CASES, ids=[c["name"] for c in VORP_CASES])
def test_vorp_case_file(case):
    """The shared case file (also run by the frontend's TypeScript port) still matches vorp()."""
    got = vorp([tuple(p) for p in case["players"]], case["league_size"], case["starters"], case["bench"])
    assert set(got) == set(case["expected"])
    for pid, (value, position) in case["expected"].items():
        assert got[pid][0] == pytest.approx(value, abs=1e-9)
        assert got[pid][1] == position


def test_points_per_game():
    from app.fantasy import points_per_game
    assert points_per_game(100.0, 20, 95.0) == 100.0
    assert points_per_game(None, 20, 95.0) == 0.0
    assert points_per_game(100.0, 0, 95.0) == 95.0      # season over: the season average
