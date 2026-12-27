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
from app.out_of_position import FANTASY_POSITION, RoleRow, find  # noqa: E402
from app.queries import fantasy_injuries, positions_in_force, role_rows  # noqa: E402
from app.trends import WINDOWS  # noqa: E402

from db.connection import connect  # noqa: E402


def main() -> None:
    with closing(connect()) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT DISTINCT season, from_round FROM fantasy_positions "
                        "WHERE season >= 2022 AND from_round > 1 AND NOT fallback ORDER BY 1, 2")
            updates = cur.fetchall()
        rows = {s: [RoleRow(*r) for r in role_rows(conn, s)] for s in {s for s, _ in updates}}
        for window in WINDOWS:
            report(conn, updates, rows, window)


def report(conn, updates: list[tuple], rows: dict[int, list[RoleRow]], window: int) -> None:
    hits: dict[str, list[bool]] = defaultdict(list)
    caught: list[bool] = []
    for season, from_round in updates:
        held = positions_in_force(conn, season, from_round - 1)
        after = positions_in_force(conn, season, from_round)
        added = {p: set(after.get(p, [])) - set(pos) for p, pos in held.items()}
        called = {}
        injured = fantasy_injuries(conn, season, False, from_round - 1)
        for x in find(rows[season], held, season, from_round - 1, window, injured)["players"]:
            position = FANTASY_POSITION[x["role"]]
            called[x["player_id"]] = position
            hit = position in added[x["player_id"]]
            for key in (x["evidence"], x["evidence"] + " " + x["role"], x["evidence"] + " " + x["group"],
                        f"{x['evidence']} {season}"):
                hits[key].append(hit)
        caught += [called.get(p) == position for p, new in added.items() for position in new]
    print(f"\nLast {window} games: {len(updates)} updates; share of flagged players given the position in the next one")
    for key in sorted(hits):
        print(f"  {key:<18} {sum(hits[key]):>4} of {len(hits[key]):<4} {sum(hits[key]) / len(hits[key]):.0%}")
    print(f"  of all {len(caught)} positions added, flagged beforehand: {sum(caught) / len(caught):.0%}")


if __name__ == "__main__":
    main()
