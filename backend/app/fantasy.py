"""Fantasy rankings: points per round and value over replacement (VORP) for a draft league's settings. Pure."""
POSITIONS = ("DEF", "MID", "RUC", "FWD")
LEAGUE_SIZES = tuple(range(6, 21, 2))
DEFAULT_LEAGUE_SIZE = 10
STARTER_LIMITS = {"DEF": (0, 6), "MID": (0, 8), "RUC": (0, 2), "FWD": (0, 6), "FLEX": (0, 4)}
DEFAULT_STARTERS = {"DEF": 2, "MID": 3, "RUC": 1, "FWD": 2, "FLEX": 0}
BENCH_LIMITS = (0, 8)
DEFAULT_BENCH = 4
BASES = ("round", "game")
ADP_PLATFORMS = ("afl", "keeper", "slyder")   # AFL Fantasy, Keeper Fantasy, Slyder Fantasy (frontend mirror: lib/adp.ts)


def points_per_round(rest_avg, games_remaining: float, remaining_rounds: int, season_avg) -> float:
    """Expected points per remaining round (byes and missed games count as 0); after the last round, the season
    average."""
    if remaining_rounds <= 0:
        return float(season_avg or 0.0)
    if rest_avg is None:
        return 0.0
    return float(rest_avg) * float(games_remaining) / remaining_rounds


def points_per_game(rest_avg, remaining_rounds: int, season_avg) -> float:
    """Expected points per game played for the rest of the season (missed games ignored: VORP's "per game" basis,
    for leagues whose bench covers absences); after the last round, the season average."""
    if remaining_rounds <= 0:
        return float(season_avg or 0.0)
    return float(rest_avg or 0.0)


def vorp(players: list[tuple[str, float, list[str]]], league_size: int, starters: dict[str, int],
         bench: int) -> dict[str, tuple[float, str | None]]:
    """player_id -> (VORP, the position it's measured at). Players are taken in descending PPR: each fills an open
    starter slot at an eligible position (the one with the fewest eligible players left below him; a tie goes to the
    position listed first), else an open FLEX (any position) slot if he has a position, else a positionless bench spot
    while any remain. FLEX only changes how many players are rostered; replacement stays per real position.
    Replacement level per position = the best PPR among eligible players left unrostered (0 if none).
    VORP = PPR - replacement at his best position."""
    order = sorted(players, key=lambda p: (-p[1], p[0]))
    below = {pos: sum(pos in p[2] for p in order) for pos in POSITIONS}
    open_slots = {pos: league_size * starters.get(pos, 0) for pos in POSITIONS}
    flex_left = league_size * starters.get("FLEX", 0)
    bench_left = league_size * bench
    rostered = set()
    for pid, _ppr, positions in order:
        for pos in positions:
            below[pos] -= 1
        eligible = [pos for pos in positions if open_slots.get(pos, 0) > 0]
        if eligible:
            pos = min(eligible, key=lambda q: (below[q], positions.index(q)))
            open_slots[pos] -= 1
            rostered.add(pid)
        elif positions and flex_left > 0:
            flex_left -= 1
            rostered.add(pid)
        elif bench_left > 0:
            bench_left -= 1
            rostered.add(pid)
    replacement = {pos: max((ppr for pid, ppr, ps in order if pid not in rostered and pos in ps), default=0.0)
                   for pos in POSITIONS}
    out = {}
    for pid, ppr, positions in order:
        if not positions:
            out[pid] = (0.0, None)
            continue
        best = max(positions, key=lambda q: (ppr - replacement[q], -positions.index(q)))
        out[pid] = (float(ppr - replacement[best]), best)
    return out
