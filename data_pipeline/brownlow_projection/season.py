"""One round's Brownlow projection: played games from their estimates, the rest as simulated pseudo-games. Pure."""
from dataclasses import dataclass, replace

import numpy as np
import pandas as pd

from brownlow_projection.debias import debiased_game_scores
from brownlow_projection.form import P3_FLOOR, form_scores, play_chances, season_form
from brownlow_projection.simulate import GameSlots, simulate_totals, summarise
from db.brownlow_projections import TABLE_COLUMNS

APPEARANCE_COLUMNS = ["match_id", "date", "round_number", "team", "player_id"]
ESTIMATE_COLUMNS = ["match_id", "player_id", "p3", "p2", "p1", "expected_votes"]
PROJECTION_COLUMNS = TABLE_COLUMNS
VOTE_SUM_TOL = 0.01


@dataclass(frozen=True)
class Settings:
    half_life: float      # games for a game's weight to halve (form and chance of playing)
    shrink: float         # games' worth of weight on last season's form
    no_history: float     # form of a player with no previous season (centred log p3)
    sigma: float = 0.0    # SD of one random strength offset per player per simulated season (log p3)


@dataclass(frozen=True)
class SeasonData:
    season: int
    appearances: pd.DataFrame           # APPEARANCE_COLUMNS: home-and-away games played so far
    estimates: pd.DataFrame             # ESTIMATE_COLUMNS: estimates of games in `appearances` (all or some)
    unplayed: list[tuple[str, str, str]]  # (game id, club, club) for each home-and-away game still to play
    prev_appearances: pd.DataFrame      # last season's, for the prior and clubs yet to play
    prev_estimates: pd.DataFrame


def latest_round(data: SeasonData) -> int | None:
    """The latest round with an estimated game, or None before any."""
    estimated = data.appearances[data.appearances["match_id"].isin(data.estimates["match_id"])]
    return None if estimated.empty else int(estimated["round_number"].max())


def as_of_round(data: SeasonData, round_: int) -> SeasonData:
    """The season as it stood after `round_`: later games become unplayed games."""
    played = data.appearances[data.appearances["round_number"] <= round_]
    later = data.appearances[data.appearances["round_number"] > round_]
    unplayed = []
    for match_id, g in later.groupby("match_id", sort=True):
        clubs = sorted(g["team"].unique())
        if len(clubs) != 2:
            raise ValueError(f"Game {match_id} has clubs {clubs}, not two")
        unplayed.append((match_id, clubs[0], clubs[1]))
    estimates = data.estimates[data.estimates["match_id"].isin(played["match_id"])]
    return replace(data, appearances=played, estimates=estimates, unplayed=unplayed + list(data.unplayed))


def _candidates(data: SeasonData, half_life: float) -> pd.DataFrame:
    """Chance of playing for this season's players; last season's for clubs yet to play."""
    now = play_chances(data.appearances, half_life)
    before = play_chances(data.prev_appearances, half_life)
    before = before[~before["player_id"].isin(set(now["player_id"]))]   # traded players: current club only
    return pd.concat([now, before[~before["team"].isin(set(now["team"]))]], ignore_index=True)


def _player_teams(appearances: pd.DataFrame, candidates: pd.DataFrame) -> pd.Series:
    current = appearances.sort_values(["date", "match_id"]).groupby("player_id")["team"].last()
    rest = candidates.drop_duplicates("player_id", keep="last").set_index("player_id")["team"]
    return pd.concat([current, rest[~rest.index.isin(current.index)]])


def _estimated_games(estimates: pd.DataFrame, index: dict[str, int], sigma: float = 0.0) -> list[GameSlots]:
    """Played games from their estimates: log p3 scores, debiased for the season offset when sigma > 0 so each
    player's expected votes under the offset stay at his estimate's."""
    games = []
    for match_id, g in estimates.groupby("match_id", sort=True):
        total = float(g["expected_votes"].sum())
        if abs(total - 6.0) > VOTE_SUM_TOL:
            raise ValueError(f"Game {match_id}: expected votes sum to {total:.3f}, not 6")
        scores = np.log(np.maximum(g["p3"].to_numpy(dtype=float), P3_FLOOR))
        if sigma > 0:
            scores = debiased_game_scores(match_id, g["player_id"].tolist(), scores, sigma)
        games.append(GameSlots(np.array([index[p] for p in g["player_id"]]), scores, np.ones(len(g))))
    return games


def _line_up_games(data: SeasonData, form: pd.Series, index: dict[str, int]) -> list[GameSlots]:
    """Played games still awaiting estimates: the actual line-up, drawn from form."""
    waiting = data.appearances[~data.appearances["match_id"].isin(data.estimates["match_id"])]
    return [GameSlots(np.array([index[p] for p in g["player_id"]]), form[g["player_id"]].to_numpy(),
                      np.ones(len(g)))
            for _, g in waiting.groupby("match_id", sort=True)]


def _unplayed_games(unplayed, candidates: pd.DataFrame, form: pd.Series, index: dict[str, int]) -> list[GameSlots]:
    known = set(candidates["team"])
    games = []
    for game_id, a, b in unplayed:
        for club in (a, b):
            if club not in known:
                raise ValueError(f"No players known for {club} this season or last (game {game_id}); a new club, "
                                 f"e.g. Tasmania from 2028, needs players before its first game can be projected")
        c = candidates[candidates["team"].isin([a, b]) & (candidates["chance"] > 0)]
        games.append(GameSlots(np.array([index[p] for p in c["player_id"]]), form[c["player_id"]].to_numpy(),
                               c["chance"].to_numpy(dtype=float)))
    return games


def project(data: SeasonData, settings: Settings, ineligible: set[str], sims: int, seed: int) -> pd.DataFrame:
    """Every player's projected season (PROJECTION_COLUMNS), from `sims` simulated counts."""
    candidates = _candidates(data, settings.half_life)
    teams = _player_teams(data.appearances, candidates)
    players = sorted(set(teams.index) | set(data.estimates["player_id"]))
    index = {p: i for i, p in enumerate(players)}
    current = season_form(data.appearances, data.estimates, settings.half_life)
    prior = season_form(data.prev_appearances, data.prev_estimates, settings.half_life)["avg"]
    form = form_scores(players, current, prior, settings.shrink, settings.no_history)
    games = (_estimated_games(data.estimates, index, settings.sigma) + _line_up_games(data, form, index)
             + _unplayed_games(data.unplayed, candidates, form, index))
    totals = simulate_totals(games, len(players), sims, np.random.default_rng(seed),
                             sigma=settings.sigma)
    blocked = np.array([p in ineligible for p in players], dtype=bool)
    so_far = data.estimates.groupby("player_id")["expected_votes"].sum().reindex(players).fillna(0.0)
    return pd.DataFrame({"player_id": players, "team": teams.reindex(players).to_numpy(),
                         "votes_so_far": so_far.to_numpy(), **summarise(totals, blocked),
                         "ineligible": blocked})[PROJECTION_COLUMNS]
