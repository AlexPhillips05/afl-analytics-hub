"""The mock draft's market order: outside rankings (fantasy_market_ranks) with a little of our projected average. Only
the blended order leaves the API, never a source's own ranks."""

# Real drafts follow the public lists more than our projections, so ours only nudges a player...
OUR_WEIGHT = 0.2
# ...and is left out for a player it places more than this share of the outside rank away (and more than MIN_GAP places).
MAX_GAP, MIN_GAP = 0.3, 10


def market_order(averages: dict[str, float | None], sources: dict[str, dict[str, int]]) -> dict[str, int]:
    """player_id -> 1..N over the board. `averages`: our projected average per board player; `sources`: {source:
    {player_id: rank}}. The sources count equally; a player a source leaves out counts as one place after its last.
    With no sources the order is ours. Ties go to the higher average, then the id."""
    best_first = sorted(averages, key=lambda p: (-(averages[p] or 0.0), p))
    ours = {p: i for i, p in enumerate(best_first, start=1)}
    ranks = [{p: source.get(p, max(source.values()) + 1) for p in averages} for source in sources.values() if source]
    if not ranks:
        return ours

    def place(p: str) -> float:
        outside = sum(r[p] for r in ranks) / len(ranks)
        if abs(ours[p] - outside) > max(MIN_GAP, MAX_GAP * outside):
            return outside
        return (1 - OUR_WEIGHT) * outside + OUR_WEIGHT * ours[p]

    return {p: i for i, p in enumerate(sorted(averages, key=lambda p: (place(p), ours[p])), start=1)}
