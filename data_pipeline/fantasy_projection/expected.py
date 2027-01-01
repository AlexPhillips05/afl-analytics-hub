"""Each club's expected players for its next game before its team sheet is out. Pure.

From the club's current list (so a traded player is at his new club and a player back from injury can return), the
TEAM_SIZE players most likely to play, each at his last on-field position (a player
never named on field: his AFL Fantasy position's representative spot; neither: left out, as the model needs one).

Most likely: by the chance-of-playing model. A model fitted without the pre-season terms (spec 4's "v1") reads a
missed streak at the end of last season as a current injury, so with one of those, a club that hasn't played yet ranks
by recency-weighted share of club games instead (2015-2026 first games: players who missed the last 1, 2 or 3-5
games played 56%, 49% and 47%; v1 said 32%, 24%, 20%). The "v2" model is calibrated there, so it ranks every club.
"""
import pandas as pd

from fantasy_projection.availability import AvailabilityModel, chances_for, player_states
from fantasy_projection.new_players import with_shares
from fantasy_projection.season import last_positions
from fantasy_projection.upcoming import REPRESENTATIVE_POSITION

TEAM_SIZE = 23          # a named team: 18 on field and 5 interchange


def expected_players(history: pd.DataFrame, lists: pd.DataFrame, dob: dict, season: int, as_of,
                     teams: list[str], availability: AvailabilityModel, injuries,
                     positions: dict[str, list[str]], size: int = TEAM_SIZE,
                     new_players=None) -> dict[str, list[tuple[str, str]]]:
    """{team: [(player_id, position), ...]}, most likely first (ties by player id), for each of `teams` with a list.
    `history`: played player-game rows; `positions`: AFL Fantasy positions, for players never named on field;
    `new_players`: new_players.project for the season, or None."""
    played = history[history["played"].astype(bool)]
    states = player_states(played, lists, dob, season, pd.Timestamp(as_of), availability.half_life)
    states = states[states["team"].isin(teams)]
    if states.empty:
        return {}
    next_game = pd.DataFrame({"team": teams, "game_key": [f"next-{t}" for t in teams], "h": 1})
    ch = chances_for(availability, with_shares(states, new_players), next_game, injuries)
    last = last_positions(played)
    started = set(played.loc[(played["season"] == season) & ~played["is_final"].astype(bool), "team"])
    frame = states[["player_id", "team", "share"]].merge(ch[["player_id", "chance"]], on="player_id")
    # On the injury list and unlikely for this game (the table's chance): to the bottom pre-season too.
    hurt = frame["player_id"].isin(set(ch.loc[ch["injury_bucket"].notna() & (ch["chance"] < 0.5), "player_id"]))
    calibrated = getattr(availability, "terms", "v1") != "v1"
    by_chance = frame["team"].isin(started) | calibrated
    frame["key"] = frame["chance"].where(by_chance, frame["share"].where(~hurt, 0.0))
    out: dict[str, list[tuple[str, str]]] = {}
    for team, club in frame.sort_values(["key", "player_id"], ascending=[False, True], kind="stable").groupby(
            "team", sort=False):
        picked = []
        for pid in club["player_id"]:
            position = last.get(pid) or REPRESENTATIVE_POSITION.get((positions.get(pid) or [None])[0])
            if position:
                picked.append((pid, position))
            if len(picked) == size:
                break
        out[team] = picked
    return out
