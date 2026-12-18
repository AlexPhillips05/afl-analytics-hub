"""Lineup adjustments for predict_round.py (live) and seed_backtest.py (actual lineups, holdout beta)."""
import sys
from pathlib import Path

import pandas as pd

from db.fantasy import read_fixture_ids, read_raw_lineups
from db.lineups import (read_club_lists, read_fixture_rounds, read_player_names, read_round_chances,
                        read_round_labels)
from db.player_matches import read_player_matches
from fantasy.roster import lineup_frame
from lineups.baseline import current_baselines, current_sizes
from lineups.live import GameLineup, game_lineups
from lineups.model import LineupModel, build_deltas, load
from lineups.notes import NoteState, game_notes, lineup_notes
from lineups.strength import match_strengths
from lineups.values import value_after, value_track

LINEUP_PATH = Path(__file__).resolve().parent.parent / "data" / "lineup_model.joblib"
VALUE_FIRST = 2012
NOTES_FIRST = 2022       # the honest backtest seasons


def load_adopted(path: Path = LINEUP_PATH) -> LineupModel | None:
    """The saved lineup model if it exists and passed its gates, else None (plain Elo)."""
    if not path.exists():
        return None
    model = load(path)
    return model if model.adopted else None


def _games(conn) -> pd.DataFrame:
    games = read_player_matches(conn)
    return games[games["season"] >= VALUE_FIRST].reset_index(drop=True)


def stale_reason(games_latest, matches_latest) -> str | None:
    """Why the player data can't be trusted for live adjustments (none, or older than the latest match), else None."""
    if games_latest is None:
        return "no player match data (player_matches is empty)"
    if matches_latest is not None and games_latest < matches_latest:
        return f"player match data ({games_latest}) is older than the latest match ({matches_latest})"
    return None


def _latest_match_date(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT max(date) FROM matches")
        return cur.fetchone()[0]


def live_adjustments(conn, model: LineupModel, upcoming: list[tuple]) -> dict[str, GameLineup]:
    """fixture_id -> GameLineup for `upcoming` rows (id, season, home, away, venue). {} (plain Elo) when the player
    data is missing or behind the matches, with a warning."""
    games = _games(conn)
    reason = stale_reason(games["date"].max() if len(games) else None, _latest_match_date(conn))
    if reason is not None:
        print(f"WARNING: lineups skipped, tips are plain Elo: {reason}.", file=sys.stderr)
        return {}
    pre, values = value_track(games, model.settings.value, model.replacement)
    strengths = match_strengths(games, pre)
    baselines = current_baselines(strengths, model.settings.baseline_half_life)
    sizes = current_sizes(strengths, model.settings.baseline_half_life)
    round_labels = read_round_labels(conn)
    open_ids = {fid for fid, *_ in upcoming}
    sheets = lineup_frame(read_raw_lineups(conn), read_fixture_ids(conn), open_ids)
    return game_lineups([(fid, home, away) for fid, _, home, away, _ in upcoming], sheets, read_round_chances(conn),
                        values, model.replacement, baselines, model.beta,
                        note_state(games, model, round_labels), read_club_lists(conn),
                        read_player_names(conn), sizes, read_fixture_rounds(conn, open_ids))


def backtest_sides(games: pd.DataFrame, history: pd.DataFrame, model: LineupModel) -> dict[str, tuple[float, float]]:
    """match_id -> (home, away) adjustment in Elo points from the actual lineups, with the holdout beta."""
    d = build_deltas(games, model.settings, model.replacement).set_index(["match_id", "team"])["delta"].to_dict()
    return {m: (model.holdout_beta * d.get((m, h), 0.0), model.holdout_beta * d.get((m, a), 0.0))
            for m, h, a in zip(history["match_id"], history["home_team"], history["away_team"])}


def _with_codes(games: pd.DataFrame, round_labels: dict[str, str]) -> pd.DataFrame:
    return games.assign(round_code=games["match_id"].map(round_labels).fillna("?"))


def _walk(games: pd.DataFrame, model: LineupModel, round_labels: dict[str, str]):
    """Yield (match rows, values after) for each match in order."""
    after = value_after(games, model.settings.value, model.replacement)
    coded = _with_codes(games, round_labels)
    for _, idx in coded.groupby("match_id", sort=False).indices.items():
        yield coded.iloc[idx], after.iloc[idx]


def note_state(games: pd.DataFrame, model: LineupModel, round_labels: dict[str, str]) -> NoteState:
    """A NoteState with every game added (for notes on the games to come)."""
    state = NoteState()
    for rows, values in _walk(games, model, round_labels):
        state.add_match(rows, values)
    return state


def backtest_notes(games: pd.DataFrame, history: pd.DataFrame, model: LineupModel, names: dict[str, str],
                   lists: dict[tuple[int, str], set[str]], round_labels: dict[str, str],
                   first: int = NOTES_FIRST) -> dict[str, list[dict]]:
    """match_id -> notes for each match of `history` from season `first`, from the actual lineups, with the state
    (values, club histories) as it stood before that match and the holdout beta."""
    homes = dict(zip(history["match_id"], history["home_team"]))
    state, out = NoteState(), {}
    for rows, values in _walk(games, model, round_labels):
        match_id, season = rows["match_id"].iloc[0], int(rows["season"].iloc[0])
        if match_id in homes and season >= first:
            sides = {}
            for team, group in rows.groupby("team", sort=False):
                sides[team] = lineup_notes(team, [(p, 1.0) for p in group["player_id"]], state.history(team),
                                           lambda p: state.value(p, model.replacement), model.holdout_beta,
                                           model.replacement, names, season, lists.get((season, team)))
            home = homes[match_id]
            out[match_id] = game_notes(sides.pop(home, []), sum(sides.values(), []))
        state.add_match(rows, values)
    return out


def backtest_games(conn) -> pd.DataFrame:
    return _games(conn)


def tip_lineups(conn, upcoming: list[tuple], load=load_adopted, adjust=live_adjustments) -> tuple[dict, str]:
    """(adjustments, model_version suffix) for predict_round.py. Plain Elo ({}, "") when no model is adopted, or, with a
    loud warning on stderr, when computing the adjustments fails: the tips must still be stored."""
    model = load()
    if model is None:
        return {}, ""
    try:
        lineups = adjust(conn, model, upcoming) if upcoming else {}
    except Exception as error:   # noqa: BLE001 - any lineup failure must not block the tips
        print(f"WARNING: lineup adjustments failed, tips are plain Elo: {type(error).__name__}: {error}",
              file=sys.stderr)
        return {}, ""
    return lineups, (f"+lineup:{model.settings.value.metric}" if lineups else "")
