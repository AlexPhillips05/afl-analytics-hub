"""One as-of projection of a season: every listed player's remaining games (spec 1 model, chance of playing), then a
simulated season. Home-and-away games only. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fantasy.features import build_features
from fantasy.load import LINES, combine, position_group, quarter_factor, upcoming_frame
from fantasy.ramp import RampState
from fantasy_projection.availability import AvailabilityModel, chances_for, player_states
from fantasy_projection.between import add_season_features
from fantasy_projection.development import development_features
from fantasy_projection.in_season import so_far as average_so_far
from fantasy_projection.level import players_per_club, points_to_add, target_average
from fantasy_projection.low_minutes import low_minutes_games, recent_low_minutes
from fantasy_projection.new_players import with_shares
from fantasy_projection.ramp_season import expected_multipliers, ramp_states, slot_after_bye
from fantasy_projection.simulate import simulate_season
from fantasy_projection.upcoming import REPRESENTATIVE_POSITION, score_sd, upcoming_rows

SEASON_ROW_COLUMNS = ("player_id", "team", "games_so_far", "avg_so_far", "expected_games_remaining",
                      "expected_rest_avg", "expected_season_avg", "expected_season_total", "season_avg_p10",
                      "season_avg_p90", "season_total_p10", "season_total_p90", "chance_next", "remaining_rounds",
                      "p_avg_100")


@dataclass
class SeasonInputs:
    season: int
    after_round: int
    remaining_rounds: int
    players: pd.DataFrame        # player_id, team, age, games_so_far, points_so_far, chance_next (his club's next game,
    #                              a bye round skipped; NaN when his club has no remaining games), proj_avg
    #                              (rest_average in normal-length points) and the adjustments' columns
    #                              (development, between)
    expected: np.ndarray         # (players, slots) expected score if he plays (no age adjustment); NaN: no game
    sd: np.ndarray
    chance: np.ndarray
    rounds: pd.DataFrame         # player_id, team, round_number, game_key, opponent, chance, expected_score, score_sd
    level_target: float | None = None    # league average to land on (level.py); None: no level step


def rest_average(chance: np.ndarray, expected: np.ndarray) -> np.ndarray:
    """Per player: the chance-weighted average expected score over the remaining games (NaN with no chance of one)."""
    games = chance.sum(axis=1)
    points = (chance * np.nan_to_num(expected)).sum(axis=1)
    return np.where(games > 0, points / np.maximum(games, 1e-12), np.nan)


def last_positions(history: pd.DataFrame) -> dict[str, str]:
    """Each player's last named ON-FIELD position. Bench (INT, SUB), emergency and missing positions are skipped: the
    bench is a week-to-week call, and the TOG history already carries how often he plays limited minutes."""
    played = history[history["played"].astype(bool)].sort_values("date", kind="stable")
    on_field = played[played["position"].map(position_group).isin(LINES)]
    return on_field.groupby("player_id")["position"].last().to_dict()


def _expected_rows(model, history: pd.DataFrame, up: pd.DataFrame) -> pd.DataFrame:
    """The upcoming rows (in `up`'s order) with expected_score and score_sd from the per-game model."""
    f = build_features(combine(history, upcoming_frame(up)), model.settings)
    rows = f[~f["played"].astype(bool)]
    exp = model.expected(rows)
    return rows.assign(expected_score=exp["expected_score"].to_numpy(), score_sd=score_sd(model, rows, exp))


def projection_inputs(model, availability: AvailabilityModel, games: pd.DataFrame, lists: pd.DataFrame, dob: dict,
                      season: int, after_round: int, as_of, schedule: pd.DataFrame, positions: dict[str, list[str]],
                      injuries=None, ramp=None, level: bool = False, low_minutes: bool = False,
                      season_model: pd.Series | None = None, new_players=None) -> SeasonInputs:
    """`games`: played player-game rows (any later than as_of are ignored). `schedule`: the season's home-and-away
    games still to play (SCHEDULE_COLUMNS). `positions`: fantasy positions, for players with no games. `ramp`: a
    fantasy.ramp.RampTable (None or not adopted: no ramp-up). `level`: set the league average to land on (level.py).
    `low_minutes`: count low-minutes games at half weight (low_minutes.py): the average of the projection with and
    without them, for players with one this season or last. `season_model`: season_model.season_averages for the
    season, for the blend (calibration.adjustment). `new_players`: new_players.project for the season, or None."""
    as_of = pd.Timestamp(as_of)
    history = games[games["played"].astype(bool) & (games["date"] <= as_of)]
    roster = lists[lists["season"] == season].drop_duplicates("player_id", keep="last")[["player_id", "team"]].copy()
    last = last_positions(history)
    roster["position"] = [last[p] if pd.notna(last.get(p)) else REPRESENTATIVE_POSITION[(positions.get(p) or ["MID"])[0]]
                          for p in roster["player_id"]]
    states = player_states(history, lists, dob, season, as_of, availability.half_life)
    this = history[(history["season"] == season) & ~history["is_final"].astype(bool)]
    so_far = this.groupby("player_id")["fantasy_points"].agg(["sum", "count"])
    players = roster[["player_id", "team"]].merge(states[["player_id", "age"]], on="player_id", how="left")
    players["games_so_far"] = players["player_id"].map(so_far["count"]).fillna(0).astype(int)
    players["points_so_far"] = players["player_id"].map(so_far["sum"]).fillna(0.0)
    dev = development_features(history, season).set_index("player_id")
    players["established"] = players["player_id"].map(dev["established"]).fillna(False).astype(bool)
    players["form_gap"] = players["player_id"].map(dev["form_gap"]).fillna(0.0).astype(float)
    players = add_season_features(players, history, season)
    if season_model is not None:
        players["season_model"] = players["player_id"].map(season_model).astype(float)
    if new_players is not None and not new_players.rows.empty:
        players["new_average"] = players["player_id"].map(new_players.rows["average"]).astype(float)
        players["career_games"] = players["player_id"].map(states.set_index("player_id")["career_games"]).fillna(0)
    flags = low_minutes_games(history)
    form = average_so_far(history, flags, season)        # for the in-season step (in_season.py)
    players["in_games"] = players["player_id"].map(form["in_games"]).fillna(0).astype(int)
    players["in_average"] = players["player_id"].map(form["in_average"]).astype(float)
    players["low_recent"] = players["player_id"].isin(recent_low_minutes(history, flags))
    target = target_average(history, season) if level else None

    up = upcoming_rows(roster, schedule)
    if up.empty:
        return _no_games(season, after_round, players)
    rows = _expected_rows(model, history, up)
    recent = history["season"] >= season - 1          # an older game has almost no weight left
    who = set(history.loc[flags & recent, "player_id"])
    if low_minutes and who:
        without = _expected_rows(model, history[~flags], up)
        half = rows["player_id"].isin(who).to_numpy()
        for c in ("expected_score", "score_sd"):
            both = (rows[c].to_numpy() + without[c].to_numpy()) / 2
            rows[c] = np.where(half, both, rows[c].to_numpy())
    team_games = schedule_team_games(schedule)
    ch = chances_for(availability, with_shares(states, new_players), team_games, injuries, players_per_club(season))
    rows = rows.merge(ch[["player_id", "game_key", "chance"]], on=["player_id", "game_key"], how="left")
    rows["chance"] = rows["chance"].fillna(0.0)
    rows = rows.sort_values(["player_id", "date"], kind="stable")
    rows["slot"] = rows.groupby("player_id").cumcount()
    order = players["player_id"].tolist()
    if ramp is not None and ramp.adopted:
        rows = _with_ramp(rows, order, history, roster, season, ramp)
    matrix = {c: rows.pivot(index="player_id", columns="slot", values=c).reindex(order).to_numpy(float)
              for c in ("expected_score", "score_sd", "chance")}
    first = rows[rows["slot"] == 0].set_index("player_id")["chance"]
    players["chance_next"] = players["player_id"].map(first)
    chance = np.nan_to_num(matrix["chance"])
    players["proj_avg"] = rest_average(chance, matrix["expected_score"]) / quarter_factor(season)
    return SeasonInputs(season, after_round, int(schedule["round_number"].nunique()), players,
                        matrix["expected_score"], matrix["score_sd"], chance,
                        _round_table(rows, roster, schedule), target)


def _with_ramp(rows: pd.DataFrame, order: list[str], history: pd.DataFrame, roster: pd.DataFrame, season: int,
               ramp) -> pd.DataFrame:
    """rows with expected_score and score_sd scaled by each game's expected ramp-up factor."""
    rows = rows.assign(after_bye=slot_after_bye(rows, history, season))
    chance = rows.pivot(index="player_id", columns="slot", values="chance").reindex(order).to_numpy(float)
    bye = (rows.pivot(index="player_id", columns="slot", values="after_bye").reindex(order)
           .eq(True).to_numpy(bool))
    states = ramp_states(history, season, dict(zip(roster["player_id"], roster["team"])))
    mult = expected_multipliers([states.get(p, RampState()) for p in order], bye, np.nan_to_num(chance), ramp)
    pos = {p: i for i, p in enumerate(order)}
    factor = mult[rows["player_id"].map(pos).to_numpy(), rows["slot"].to_numpy()]
    return rows.assign(expected_score=rows["expected_score"] * factor, score_sd=rows["score_sd"] * factor)


def schedule_team_games(schedule: pd.DataFrame) -> pd.DataFrame:
    """team, game_key, h (1 = the club's next game) from the remaining schedule."""
    sides = pd.concat([schedule[["game_key", "date", "home_team"]].rename(columns={"home_team": "team"}),
                       schedule[["game_key", "date", "away_team"]].rename(columns={"away_team": "team"})])
    sides = sides.sort_values(["date", "game_key"], kind="stable")
    sides["h"] = sides.groupby("team").cumcount() + 1
    return sides[["team", "game_key", "h"]].reset_index(drop=True)


def _round_table(rows: pd.DataFrame, roster: pd.DataFrame, schedule: pd.DataFrame) -> pd.DataFrame:
    """One row per player per remaining round; a round without a game for his club is a bye (no game, chance 0)."""
    rounds = sorted(schedule["round_number"].unique())
    grid = roster[["player_id", "team"]].merge(pd.DataFrame({"round_number": rounds}), how="cross")
    games = rows[["player_id", "round_number", "game_key", "opponent", "chance", "expected_score", "score_sd", "slot"]]
    out = grid.merge(games, on=["player_id", "round_number"], how="left")
    out["chance"] = out["chance"].fillna(0.0)
    out["game_key"] = out["game_key"].astype(object).where(out["game_key"].notna(), None)
    out["opponent"] = out["opponent"].astype(object).where(out["opponent"].notna(), None)
    return out.sort_values(["player_id", "round_number"]).reset_index(drop=True)


def _no_games(season: int, after_round: int, players: pd.DataFrame) -> SeasonInputs:
    empty = np.zeros((len(players), 0))
    players = players.assign(chance_next=np.nan, proj_avg=np.nan)
    rounds = pd.DataFrame(columns=["player_id", "team", "round_number", "game_key", "opponent", "chance",
                                   "expected_score", "score_sd", "slot"])
    return SeasonInputs(season, after_round, 0, players, empty, empty, empty, rounds)


def _with_adjustment(inputs: SeasonInputs, adjust) -> np.ndarray:
    return inputs.expected * adjust.for_players(inputs.players)[:, None]


def league_average(inputs: SeasonInputs, adjust) -> float:
    """The chance-weighted average score per player per remaining game after the player adjustment, before the level."""
    return -points_to_add(_with_adjustment(inputs, adjust), inputs.chance, 0.0)


def adjusted_expected(inputs: SeasonInputs, adjust) -> tuple[np.ndarray, float]:
    """(expected scores after the player adjustment and the level step, points the level step added)."""
    expected = _with_adjustment(inputs, adjust)
    if inputs.level_target is None:
        return expected, 0.0
    added = points_to_add(expected, inputs.chance, inputs.level_target)
    return np.maximum(expected + added, 0.0), added


def simulated(inputs: SeasonInputs, sigma: float, adjust, n_sims: int = 2000, seed: int = 0, tau: float = 0.0,
              keep: int = 0) -> dict[str, np.ndarray]:
    """simulate_season for the inputs, in inputs.players order, with the player adjustment applied to expected scores
    and SDs. Players are simulated in id order, so their random draws don't depend on how the database sorts clubs (the
    local and live ones differ: GWS comes before or after Geelong)."""
    p = inputs.players
    mult = adjust.for_players(p)[:, None]
    expected, _ = adjusted_expected(inputs, adjust)
    order = np.argsort(p["player_id"].to_numpy(str), kind="stable")
    sim = simulate_season(p["points_so_far"].to_numpy()[order], p["games_so_far"].to_numpy()[order], expected[order],
                          (inputs.sd * mult)[order], inputs.chance[order], sigma, n_sims, seed, tau, keep)
    back = np.argsort(order)
    return {key: values[:, back] if values.ndim == 3 else values[back] for key, values in sim.items()}


def season_rows(inputs: SeasonInputs, sim: dict[str, np.ndarray]) -> pd.DataFrame:
    """Season rows (SEASON_ROW_COLUMNS) from simulated()."""
    p = inputs.players
    games = p["games_so_far"].to_numpy()
    out = pd.DataFrame({
        "player_id": p["player_id"], "team": p["team"], "games_so_far": games,
        "avg_so_far": np.where(games > 0, p["points_so_far"] / np.maximum(games, 1), np.nan),
        "expected_games_remaining": sim["exp_games"], "expected_rest_avg": sim["rest_avg"],
        "expected_season_avg": sim["season_avg"], "expected_season_total": sim["total"],
        "season_avg_p10": sim["avg_p10"], "season_avg_p90": sim["avg_p90"],
        "season_total_p10": sim["total_p10"], "season_total_p90": sim["total_p90"],
        "chance_next": p["chance_next"].to_numpy(float), "remaining_rounds": inputs.remaining_rounds,
        "p_avg_100": sim["p_avg_100"],
    })
    return out[list(SEASON_ROW_COLUMNS)].reset_index(drop=True)


def summarise(inputs: SeasonInputs, sigma: float, adjust, n_sims: int = 2000, seed: int = 0,
              tau: float = 0.0) -> pd.DataFrame:
    """Season rows from the inputs, with the player adjustment (the between-season correction, the development
    adjustment or the age curve: anything with for_players)."""
    return season_rows(inputs, simulated(inputs, sigma, adjust, n_sims, seed, tau))


def round_rows(inputs: SeasonInputs, adjust) -> pd.DataFrame:
    """The per-round table with the player adjustment and the level step applied."""
    mult = pd.Series(adjust.for_players(inputs.players), index=inputs.players["player_id"].to_numpy())
    m = inputs.rounds["player_id"].map(mult).fillna(1.0).to_numpy()
    added = adjusted_expected(inputs, adjust)[1]
    return inputs.rounds.assign(expected_score=(inputs.rounds["expected_score"] * m + added).clip(lower=0.0),
                                score_sd=inputs.rounds["score_sd"] * m)
