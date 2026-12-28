"""Check the Out of position page's calls (backend/app/out_of_position.py) against AFL Fantasy's in-season position
updates, 2022 on: of the players flagged just before an update, how many got that position in it? AFL Fantasy adds
positions from where players actually spent their time, so it is independent of the team sheets and stats used here.

Usage (repo root, backend or data_pipeline venv):  python data_pipeline/validate_out_of_position.py   (~10 s, read-only)
"""
import sys
from collections import defaultdict
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.out_of_position import FIRST_SEASON, RoleRow, check_update  # noqa: E402
from app.queries import fantasy_injuries, position_updates, positions_in_force, role_rows  # noqa: E402
from app.trends import WINDOWS  # noqa: E402

from db.connection import connect  # noqa: E402


def main() -> None:
    with closing(connect()) as conn:
        updates = [(s, r) for s, found in position_updates(conn, FIRST_SEASON).items() for r in found]
        rows = {s: [RoleRow(*r) for r in role_rows(conn, s)] for s in {s for s, _ in updates}}
        for window in WINDOWS:
            report(conn, updates, rows, window)


def report(conn, updates: list[tuple], rows: dict[int, list[RoleRow]], window: int) -> None:
    hits: dict[str, list[bool]] = defaultdict(list)
    caught: list[bool] = []
    for season, from_round in updates:
        held = positions_in_force(conn, season, from_round - 1)
        after = positions_in_force(conn, season, from_round)
        last = from_round - 1
        checked = check_update(rows[season], held, after, season, [last], window,
                               {last: fantasy_injuries(conn, season, False, last)})
        for x in checked["calls"]:
            for key in (x["evidence"], x["evidence"] + " " + x["role"], x["evidence"] + " " + x["group"],
                        f"{x['evidence']} {season}"):
                hits[key].append(x["hit"])
        caught += [g["call"] in ("strong", "possible") for g in checked["gained"] if g["call"] != "unlisted"]
    print(f"\nLast {window} games: {len(updates)} updates; share of flagged players given the position in the next one")
    for key in sorted(hits):
        print(f"  {key:<18} {sum(hits[key]):>4} of {len(hits[key]):<4} {sum(hits[key]) / len(hits[key]):.0%}")
    print(f"  of all {len(caught)} positions added, flagged beforehand: {sum(caught) / len(caught):.0%}")


if __name__ == "__main__":
    main()
