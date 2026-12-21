"""Writes vorp_cases.json: VORP inputs with app.fantasy.vorp's outputs. pytest and the frontend's Vitest both run it, so
the TypeScript port (frontend/lib/draft/vorp.ts) stays identical. Run from backend/: PYTHONPATH=. python
tests/fixtures/make_vorp_cases.py"""
import json
import random
from pathlib import Path

from app.fantasy import vorp

ONE = {"DEF": 1, "MID": 1, "RUC": 1, "FWD": 1}
STD = {"DEF": 2, "MID": 3, "RUC": 1, "FWD": 2}
COMBOS = [["DEF"], ["MID"], ["RUC"], ["FWD"], ["DEF", "MID"], ["MID", "FWD"], ["RUC", "FWD"], ["DEF", "FWD"],
          ["DEF", "MID", "FWD"]]
WEIGHTS = [20, 25, 6, 20, 8, 8, 4, 5, 1]


def random_pool(seed: int, n: int) -> list:
    rng = random.Random(seed)
    return [[f"p{i:03d}", round(rng.uniform(20, 120), 3), rng.choices(COMBOS, WEIGHTS)[0]] for i in range(n)]


CASES = [
    ("replacement by position",
     [["m1", 100, ["MID"]], ["m2", 90, ["MID"]], ["m3", 80, ["MID"]], ["d1", 70, ["DEF"]], ["d2", 50, ["DEF"]],
      ["r1", 85, ["RUC"]], ["r2", 40, ["RUC"]], ["f1", 60, ["FWD"]], ["f2", 55, ["FWD"]]],
     1, {"DEF": 1, "MID": 2, "RUC": 1, "FWD": 1}, 0),
    ("multi position, no bench",
     [["m1", 100, ["MID"]], ["x", 95, ["MID", "FWD"]], ["m2", 90, ["MID"]], ["f1", 60, ["FWD"]],
      ["f2", 50, ["FWD"]], ["f3", 45, ["FWD"]]], 1, ONE, 0),
    ("multi position, bench 1",
     [["m1", 100, ["MID"]], ["x", 95, ["MID", "FWD"]], ["m2", 90, ["MID"]], ["f1", 60, ["FWD"]],
      ["f2", 50, ["FWD"]], ["f3", 45, ["FWD"]]], 1, ONE, 1),
    ("ties broken by id",
     [["b", 50, ["MID"]], ["a", 50, ["MID"]], ["c", 50, ["MID", "DEF"]], ["d", 40, ["DEF"]]], 1, ONE, 1),
    ("empty pool", [], 10, STD, 4),
    ("pool smaller than the slots", [["m1", 90, ["MID"]], ["d1", 70, ["DEF"]]], 10, STD, 4),
    ("positionless player", [["m1", 90, ["MID"]], ["x", 80, []], ["m2", 60, ["MID"]]], 1, ONE, 0),
    ("zero ppr", [["m1", 0, ["MID"]], ["m2", 0, ["MID"]]], 1, ONE, 0),
    ("flex hand case",
     [["x", 95, []], ["m1", 100, ["MID"]], ["m2", 90, ["MID"]], ["m3", 80, ["MID"]], ["d1", 70, ["DEF"]],
      ["r1", 60, ["RUC"]], ["f1", 50, ["FWD"]], ["f2", 40, ["FWD"]]], 1, {**ONE, "FLEX": 1}, 0),
    ("flex 2 with bench 1",
     [["m1", 100, ["MID"]], ["x", 95, ["MID", "FWD"]], ["m2", 90, ["MID"]], ["f1", 60, ["FWD"]],
      ["d1", 55, ["DEF"]], ["f2", 50, ["FWD"]], ["f3", 45, ["FWD"]]], 1, {**ONE, "FLEX": 2}, 1),
    ("random 300, 10 teams", random_pool(7, 300), 10, STD, 4),
    ("random 300, 10 teams, FLEX 1", random_pool(23, 300), 10, {**STD, "FLEX": 1}, 4),
    ("random 300, 6 teams, bench 0", random_pool(11, 300), 6, STD, 0),
    ("random 400, 8 teams, FLEX 4, bench 0", random_pool(29, 400), 8, {**STD, "FLEX": 4}, 0),
    ("random 500, 20 teams, big lineup", random_pool(19, 500), 20, {"DEF": 6, "MID": 8, "RUC": 2, "FWD": 6}, 8),
]


def main() -> None:
    out = []
    for name, players, league_size, starters, bench in CASES:
        got = vorp([(p, ppr, pos) for p, ppr, pos in players], league_size, starters, bench)
        out.append({"name": name, "league_size": league_size, "starters": starters, "bench": bench,
                    "players": players, "expected": {pid: [v, pos] for pid, (v, pos) in got.items()}})
    path = Path(__file__).with_name("vorp_cases.json")
    path.write_text(json.dumps(out, indent=1) + "\n")
    print(f"wrote {len(out)} cases to {path}")


if __name__ == "__main__":
    main()
