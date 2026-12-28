"""Check DPP watch's "possible reason" (backend/app/role_reasons.py) on the 2022 on boards, last 5 games: when a teammate
who did the job goes out, does a flagged player do more of it more often than when one who didn't do it goes out? And is
the extra still there once the teammate is back? And how often did a teammate move the other way as he took a new role,
against the same pair of moves at other clubs that round?

Usage (repo root, backend or data_pipeline venv):  python data_pipeline/validate_role_reasons.py   (~10 s, read-only)
"""
import sys
from collections import defaultdict
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.out_of_position import FIRST_SEASON, RoleRow, find  # noqa: E402
from app.queries import fantasy_injuries, position_seasons, positions_in_force, role_rows  # noqa: E402
from app.role_reasons import HOLDER_SHARE, JOBS, MIN_GAIN, Games, explain, swap  # noqa: E402

from db.connection import connect  # noqa: E402

NEXT_GAMES = 5


def main() -> None:
    rose: dict[tuple, list[bool]] = defaultdict(list)
    later: dict[tuple, list[float]] = defaultdict(list)
    given: dict[str, list[bool]] = defaultdict(list)
    swaps: dict[str, list[bool]] = defaultdict(list)
    elsewhere: dict[str, list[bool]] = defaultdict(list)
    swappers: dict[str, set] = defaultdict(set)
    with closing(connect()) as conn:
        for season, rounds in position_seasons(conn, FIRST_SEASON):
            rows = [RoleRow(*r) for r in role_rows(conn, season)]
            full = Games(rows, season, 99)
            for round_ in rounds:
                held = positions_in_force(conn, season, round_ + 1)
                games = Games(rows, season, round_)
                for p in find(rows, held, season, round_, injured=fantasy_injuries(conn, season, False, round_))["players"]:
                    club, pid, job = p["team"], p["player_id"], JOBS.get(p["role"])
                    given[p["role"]].append(explain(games, club, pid, p["role"], {}, None) is not None)
                    move = games.move(club, pid)
                    if move is not None and move[1] == p["role"] != move[0] and "OUT" not in move:
                        swaps[p["role"]].append(bool(games.moved(club, move[1], move[0])))
                        elsewhere[p["role"]] += [bool(games.moved(c, move[1], move[0])) for c in games.order if c != club]
                        if swap(games, club, pid, p["role"]):
                            swappers[p["role"]].add((season, pid))
                    for a in games.absences(club, pid, job) if job else ():
                        did_it, gain = a.held >= HOLDER_SHARE[job], a.without_share - a.with_share
                        if did_it or a.held <= HOLDER_SHARE[job] / 4:
                            rose[job, did_it].append(gain >= MIN_GAIN[job])
                        if did_it and gain >= MIN_GAIN[job]:
                            mine = full.played[club, pid]
                            seen = set(games.order[club])
                            for m in [m for m in full.order[club] if m not in seen and m in mine][:NEXT_GAMES]:
                                share = full.share(club, pid, [m], job)
                                if share is not None:
                                    later[job, m in full.played[club, a.player_id]].append(share - a.with_share)
    print("Flagged players doing clearly more of a job once a teammate went out (player-boards; one player counts often)")
    for job in HOLDER_SHARE:
        did, not_ = rose[job, True], rose[job, False]
        back, out = later[job, True], later[job, False]
        print(f"  {job:<15} he did the job {sum(did) / len(did):.0%} of {len(did)}, he didn't {sum(not_) / len(not_):.0%} "
              f"of {len(not_)}; extra share later: still out {sum(out) / len(out):+.0%} ({len(out)} games), "
              f"back {sum(back) / len(back):+.0%} ({len(back)})")
    print("Flagged players new to a role with a teammate who moved the other way (shown for INS and DEF only)")
    for role, v in swaps.items():
        print(f"  {role} {sum(v) / len(v):.0%} of {len(v)}, at other clubs {sum(elsewhere[role]) / len(elsewhere[role]):.0%}; "
              f"{len(swappers[role])} players shown")
    print("Flagged players given a reason: " + ", ".join(f"{k} {sum(v) / len(v):.0%} of {len(v)}" for k, v in given.items()))


if __name__ == "__main__":
    main()
