"""Shape the stored finals chances into one line per club for /ladder/chances. Pure."""
FIELDS = ("finals", "top4", "last8", "last6", "prelim", "grand_final", "premier")
_WEEKS = [("WC", "After the Wildcard round"), ("W1", "After finals week one"), ("SF", "After the semi-finals"),
          ("PF", "After the preliminary finals"), ("GF", "After the Grand Final")]


def finals_spots(season: int) -> int:
    return 10 if season >= 2026 else 8


def slot(after_round: int, season: int, final_round: int | None) -> dict:
    """`final_round`: the season's last home-and-away round with a result; later rounds are finals weeks."""
    if after_round < 0:
        return {"round": after_round, "label": "Pre", "name": "Pre-season"}
    if final_round is not None and after_round > final_round:
        weeks = _WEEKS if finals_spots(season) == 10 else _WEEKS[1:]
        label, name = weeks[min(after_round - final_round, len(weeks)) - 1]
        return {"round": after_round, "label": label, "name": name}
    if after_round == 0:
        return {"round": 0, "label": "OR", "name": "After the Opening Round"}
    return {"round": after_round, "label": str(after_round), "name": f"After Round {after_round}"}


def build_chances(rows: list[tuple], season: int, final_round: int | None) -> dict:
    """LadderChances fields from queries.chances_rows (round order)."""
    points: dict[str, list[dict]] = {}
    for _, after_round, team, *values, _sims, _at in rows:
        points.setdefault(team, []).append({"round": after_round, **dict(zip(FIELDS, values))})
    def latest(item):
        last = item[1][-1]
        return [-last[f] for f in reversed(FIELDS)] + [item[0]]
    return {
        "season": season, "source": rows[0][0], "finals_spots": finals_spots(season), "simulations": rows[-1][-2],
        "generated_at": rows[-1][-1],
        "slots": [slot(r, season, final_round) for r in sorted({row[1] for row in rows})],
        "teams": [{"team": t, "points": p} for t, p in sorted(points.items(), key=latest)],
    }
