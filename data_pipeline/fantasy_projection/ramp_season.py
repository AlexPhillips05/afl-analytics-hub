"""The ramp-up in the season projection (spec 5). A player's state before each of his club's remaining games is
uncertain (he may miss some), so each game's factor is averaged over the states he could be in, given each game's
chance of playing (taken as independent here). Pure."""
import numpy as np
import pandas as pd

from fantasy.ramp import (BYE_DAYS, LONG_MISSED, RAMP_GAMES, RampState, RampTable, advance, bucket_if_plays,
                          club_schedule)

STATES = [RampState(s, r, n) for s in (False, True) for r in range(LONG_MISSED + 1) for n in range(RAMP_GAMES)]
INDEX = {st: i for i, st in enumerate(STATES)}


def _transitions() -> tuple[np.ndarray, np.ndarray]:
    play, miss = np.zeros((len(STATES),) * 2), np.zeros((len(STATES),) * 2)
    for i, st in enumerate(STATES):
        play[i, INDEX[advance(st, True)]] = 1.0
        miss[i, INDEX[advance(st, False)]] = 1.0
    return play, miss


def expected_multipliers(states: list[RampState], after_bye: np.ndarray, chance: np.ndarray,
                         table: RampTable) -> np.ndarray:
    """(players, slots) expected ramp factor of each remaining game if he plays it. states: each player's state before
    his first remaining game; after_bye / chance: (players, slots)."""
    n, slots = chance.shape
    p = np.zeros((n, len(STATES)))
    p[np.arange(n), [INDEX[s] for s in states]] = 1.0
    play, miss = _transitions()
    factor = {b: np.array([table.factor(bucket_if_plays(st, b)) for st in STATES]) for b in (False, True)}
    out = np.ones((n, slots))
    for j in range(slots):
        f = np.where(after_bye[:, j][:, None], factor[True][None, :], factor[False][None, :])
        out[:, j] = (p * f).sum(axis=1)
        c = chance[:, j][:, None]
        p = (p * c) @ play + (p * (1.0 - c)) @ miss
    return out


def ramp_states(history: pd.DataFrame, season: int, teams: dict[str, str]) -> dict[str, RampState]:
    """Each player's state after his club's home-and-away games of `season` so far (history: played rows up to the
    as-of date). teams: player_id -> his club now; no games for it this season: RampState()."""
    h = history[(history["season"] == season) & ~history["is_final"].astype(bool) & history["played"].astype(bool)]
    order = {team: g["game_key"].tolist() for team, g in club_schedule(h).groupby("team")}
    mine = h.groupby(["player_id", "team"])["game_key"].agg(set).to_dict()
    out = {}
    for pid, team in teams.items():
        keys, state = mine.get((pid, team), set()), RampState()
        for game_key in order.get(team, []):
            state = advance(state, game_key in keys)
        out[pid] = state
    return out


def slot_after_bye(rows: pd.DataFrame, history: pd.DataFrame, season: int) -> pd.Series:
    """Per upcoming row (team, date): his club's previous home-and-away game this season (played, or still to come, by
    date) was BYE_DAYS or more before; False for the club's first game of the season."""
    h = history[(history["season"] == season) & ~history["is_final"].astype(bool)]
    played = club_schedule(h)[["team", "date"]]
    games = pd.concat([played, rows[["team", "date"]]]).drop_duplicates().sort_values(["team", "date"])
    games["after_bye"] = (games.groupby("team")["date"].diff().dt.days >= BYE_DAYS).to_numpy(bool)
    flag = games.set_index(["team", "date"])["after_bye"]
    keys = pd.MultiIndex.from_frame(rows[["team", "date"]])
    return pd.Series(flag.reindex(keys).to_numpy(bool), index=rows.index)
