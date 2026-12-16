"""One as-of projection of a season: every listed player's remaining games (spec 1 model, chance of playing), then a
simulated season. Home-and-away games only. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fantasy.features import build_features
from fantasy.load import LINES, combine, position_group, upcoming_frame
from fantasy_projection.aging import AgeCurve
from fantasy_projection.availability import AvailabilityModel, chances_for, player_states
from fantasy_projection.simulate import simulate_season
from fantasy_projection.upcoming import REPRESENTATIVE_POSITION, score_sd, upcoming_rows

SEASON_ROW_COLUMNS = ("player_id", "team", "games_so_far", "avg_so_far", "expected_games_remaining",
                      "expected_rest_avg", "expected_season_avg", "expected_season_total", "season_avg_p10",
                      "season_avg_p90", "season_total_p10", "season_total_p90", "chance_next", "remaining_rounds")


@dataclass
class SeasonInputs:
    season: int
    after_round: int
    remaining_rounds: int
    players: pd.DataFrame        # player_id, team, age, games_so_far, points_so_far, chance_next (his club's next game,
    #                              a bye round skipped; NaN when his club has no remaining games)
    expected: np.ndarray         # (players, slots) expected score if he plays (no age adjustment); NaN: no game
    sd: np.ndarray
    chance: np.ndarray
    rounds: pd.DataFrame         # player_id, team, round_number, game_key, opponent, chance, expected_score, score_sd


def last_positions(history: pd.DataFrame) -> dict[str, str]:
    """Each player's last named ON-FIELD position. Bench (INT, SUB), emergency and missing positions are skipped: the
    bench is a week-to-week call, and the TOG history already carries how often he plays limited minutes."""
    played = history[history["played"].astype(bool)].sort_values("date", kind="stable")
    on_field = played[played["position"].map(position_group).isin(LINES)]
    return on_field.groupby("player_id")["position"].last().to_dict()


def projection_inputs(model, availability: AvailabilityModel, games: pd.DataFrame, lists: pd.DataFrame, dob: dict,
                      season: int, after_round: int, as_of, schedule: pd.DataFrame, positions: dict[str, list[str]],
                      injuries=None) -> SeasonInputs:
    """`games`: played player-game rows (any later than as_of are ignored). `schedule`: the season's home-and-away
    games still to play (SCHEDULE_COLUMNS). `positions`: fantasy positions, for players with no games."""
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

    up = upcoming_rows(roster, schedule)
    if up.empty:
        return _no_games(season, after_round, players)
    f = build_features(combine(history, upcoming_frame(up)), model.settings)
    rows = f[~f["played"].astype(bool)]
    exp = model.expected(rows)
    rows = rows.assign(expected_score=exp["expected_score"].to_numpy(), score_sd=score_sd(model, rows, exp))
    team_games = schedule_team_games(schedule)
    ch = chances_for(availability, states, team_games, injuries)
    rows = rows.merge(ch[["player_id", "game_key", "chance"]], on=["player_id", "game_key"], how="left")
    rows["chance"] = rows["chance"].fillna(0.0)
    rows = rows.sort_values(["player_id", "date"], kind="stable")
    rows["slot"] = rows.groupby("player_id").cumcount()
    order = players["player_id"].tolist()
    matrix = {c: rows.pivot(index="player_id", columns="slot", values=c).reindex(order).to_numpy(float)
              for c in ("expected_score", "score_sd", "chance")}
    first = rows[rows["slot"] == 0].set_index("player_id")["chance"]
    players["chance_next"] = players["player_id"].map(first)
    return SeasonInputs(season, after_round, int(schedule["round_number"].nunique()), players,
                        matrix["expected_score"], matrix["score_sd"], np.nan_to_num(matrix["chance"]),
                        _round_table(rows, roster, schedule))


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
    games = rows[["player_id", "round_number", "game_key", "opponent", "chance", "expected_score", "score_sd"]]
    out = grid.merge(games, on=["player_id", "round_number"], how="left")
    out["chance"] = out["chance"].fillna(0.0)
    out["game_key"] = out["game_key"].astype(object).where(out["game_key"].notna(), None)
    out["opponent"] = out["opponent"].astype(object).where(out["opponent"].notna(), None)
    return out.sort_values(["player_id", "round_number"]).reset_index(drop=True)


def _no_games(season: int, after_round: int, players: pd.DataFrame) -> SeasonInputs:
    empty = np.zeros((len(players), 0))
    players = players.assign(chance_next=np.nan)
    rounds = pd.DataFrame(columns=["player_id", "team", "round_number", "game_key", "opponent", "chance",
                                   "expected_score", "score_sd"])
    return SeasonInputs(season, after_round, 0, players, empty, empty, empty, rounds)


def summarise(inputs: SeasonInputs, sigma: float, age_curve: AgeCurve, n_sims: int = 2000,
              seed: int = 0, tau: float = 0.0) -> pd.DataFrame:
    """Season rows (SEASON_ROW_COLUMNS) from the inputs, with the age multiplier applied to expected scores and SDs."""
    p = inputs.players
    mult = age_curve.multiplier(p["age"].fillna(25.0).to_numpy())[:, None]
    sim = simulate_season(p["points_so_far"].to_numpy(), p["games_so_far"].to_numpy(), inputs.expected * mult,
                          inputs.sd * mult, inputs.chance, sigma, n_sims, seed, tau)
    games = p["games_so_far"].to_numpy()
    out = pd.DataFrame({
        "player_id": p["player_id"], "team": p["team"], "games_so_far": games,
        "avg_so_far": np.where(games > 0, p["points_so_far"] / np.maximum(games, 1), np.nan),
        "expected_games_remaining": sim["exp_games"], "expected_rest_avg": sim["rest_avg"],
        "expected_season_avg": sim["season_avg"], "expected_season_total": sim["total"],
        "season_avg_p10": sim["avg_p10"], "season_avg_p90": sim["avg_p90"],
        "season_total_p10": sim["total_p10"], "season_total_p90": sim["total_p90"],
        "chance_next": p["chance_next"].to_numpy(float), "remaining_rounds": inputs.remaining_rounds,
    })
    return out[list(SEASON_ROW_COLUMNS)].reset_index(drop=True)


def round_rows(inputs: SeasonInputs, age_curve: AgeCurve) -> pd.DataFrame:
    """The per-round table with the age multiplier applied."""
    ages = inputs.players.set_index("player_id")["age"].fillna(25.0)
    mult = age_curve.multiplier(inputs.rounds["player_id"].map(ages).fillna(25.0).to_numpy())
    return inputs.rounds.assign(expected_score=inputs.rounds["expected_score"] * mult,
                                score_sd=inputs.rounds["score_sd"] * mult)
