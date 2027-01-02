"""Classic breakevens and projected prices for the live season, from the season projection's own simulated games."""
import sys

from db.classic import read_all_prices, read_prices, replace_projection
from fantasy_classic.project import SHOW_BREAKEVENS, SHOW_PRICES, project_prices, recent_scores
from fantasy_classic.real import compare, scores_by_round


def project_classic(conn, inputs, sim, games) -> str:
    """Store them; what was done, in a line. An error is reported and nothing stored: the rest of the run carries on."""
    try:
        return _project(conn, inputs, sim, games)
    except Exception as e:  # noqa: BLE001  (prices must never stop the projections, tips or ladder)
        conn.rollback()
        print(f"Warning: Classic prices weren't projected ({type(e).__name__}: {e})", file=sys.stderr)
        return "Classic: not projected (see the warning)"


def _project(conn, inputs, sim, games) -> str:
    if not SHOW_BREAKEVENS:
        return "Classic: projections are off (the formula failed its check)"
    round_, prices = read_prices(conn, inputs.season)
    if round_ is None:
        return "Classic: no prices for this season yet"
    if not inputs.remaining_rounds:
        return "Classic: no games left to price"
    due = max(inputs.after_round, 0) + 1
    if round_ != due:
        return (f"Classic: prices are for round {round_}, not {due}, so nothing was projected "
                "(run update_round.sh again)")
    ids = inputs.players["player_id"].tolist()
    if not prices.keys() & set(ids):
        return "Classic: none of the priced players are on a list"
    real = compare(read_all_prices(conn, inputs.season), scores_by_round(games, inputs.season), round_)
    recent = recent_scores(games, inputs.season, round_, ids)
    out = project_prices(inputs, sim, prices, recent, inputs.season, round_, real.magic)
    if real.problem:
        replace_projection(conn, inputs.season, inputs.after_round, out.values.iloc[:0], out.prices.iloc[:0], {})
        print(f"Warning: Classic breakevens and projected prices are off: {real.problem}", file=sys.stderr)
        return "Classic: prices only (see the warning)"
    written = replace_projection(conn, inputs.season, inputs.after_round, out.values,
                                 out.prices if SHOW_PRICES else out.prices.iloc[:0], out.magic if SHOW_PRICES else {})
    left = inputs.rounds[inputs.rounds["game_key"].notna() & inputs.rounds["round_number"].between(1, round_ - 1)]
    magic = ", ".join(f"{m:,.0f}" for m in list(out.magic.values())[:6])
    if real.magic is not None:
        magic += (f"; last round's real one {real.magic:,.0f}, formula ${real.formula_error:,.0f} out with it"
                  + (f", ${real.in_use_error:,.0f} out a round ahead" if real.rounds > 1 else ""))
    return (f"Classic: {written} players priced from round {round_}; magic number over the next rounds {magic}"
            + (f"; {left['game_key'].nunique()} earlier games still to come were left out" if len(left) else ""))
