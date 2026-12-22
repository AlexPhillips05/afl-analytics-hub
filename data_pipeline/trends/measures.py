"""Player trends measures (spec 2026-12-23-fantasy-player-trends): per-game values, then each listed player's
season and recent values after a round, for a window of N games. Home-and-away games he played (TOG > 0). Pure."""
import math

import numpy as np
import pandas as pd

from fantasy.load import LINES, position_group

MODEL_MEASURES = ("fantasy_points", "time_on_ground", "cba_share", "kick_in_share", "hitout_share")
ROLE_MEASURES = ("time_on_ground", "cba_share", "kick_in_share", "hitout_share")
STAT_MEASURES = ("disposals", "kicks", "handballs", "marks", "tackles", "contested_possessions", "clearances",
                 "inside_50s", "metres_gained", "intercepts", "goals")
MEASURES = (*MODEL_MEASURES, *STAT_MEASURES)
WINDOWS = (3, 5, 8)
DEFAULT_WINDOW = 5          # tested 2026-12-23: best at predicting the next 5 games (points, TOG)
MIN_GAMES = 3               # listed: at least this many games this season
EXTRA_GAMES = 3             # season baseline: at least window + EXTRA_GAMES games, topped up from last season
MIN_SEASON_TOG = 50.0       # listed: season TOG average at least this (%)
AHEAD = 5                   # the lasting-impact target: his next AHEAD games
CBA_ATTENDERS = 4           # a team sends four players to each centre bounce
SHARES = {"cba_share": ("centre_bounce_attendances", CBA_ATTENDERS), "kick_in_share": ("kick_ins", 1.0),
          "hitout_share": ("hitouts", 1.0)}
GAME_COLUMNS = ("player_id", "team", "season", "round_number", "date", "line", *MEASURES)


def game_values(pm: pd.DataFrame) -> pd.DataFrame:
    """read_player_matches() rows -> one row per home-and-away game played (TOG > 0) with every measure. A share is
    missing (not 0) when the team's total for the game is 0 or unrecorded (CBAs and kick-ins exist from 2021)."""
    g = pm[~pm["is_final"].astype(bool) & (pm["time_on_ground"].astype(float) > 0)].copy()
    team_game = [g["match_id"], g["team"]]
    for name, (col, scale) in SHARES.items():
        value = g[col].astype(float)
        total = value.groupby(team_game).transform("sum").replace(0.0, np.nan)
        g[name] = value / total * scale
    g["line"] = g["position"].map(position_group)
    g["date"] = pd.to_datetime(g["date"])
    g["season"] = g["season"].astype(int)
    for m in MEASURES:
        g[m] = g[m].astype(float)
    return g[list(GAME_COLUMNS)].sort_values(["player_id", "date"], kind="stable").reset_index(drop=True)


def as_of_rounds(games: pd.DataFrame, season: int) -> list[int]:
    """The season's home-and-away rounds with games, in order."""
    return sorted(int(r) for r in games.loc[games["season"] == season, "round_number"].unique())


def _empty() -> pd.DataFrame:
    cols = ["player_id", "team", "games", "line", "prior_games", "last_round", "games_missed",
            *(f"{k}_{m}" for m in MEASURES for k in ("season", "recent"))]
    return pd.DataFrame(columns=cols)


def _prior_games(games: pd.DataFrame, season: int, wanted: pd.Series) -> pd.DataFrame:
    """Each player's most recent `wanted[player]` games of `season` (any club; fewer if he has fewer). `games` sorted
    by player then date."""
    wanted = wanted[wanted > 0]
    prev = games[(games["season"] == season) & games["player_id"].isin(wanted.index)]
    from_end = prev.groupby("player_id", sort=False).cumcount(ascending=False)
    return prev[from_end < prev["player_id"].map(wanted)]


def _games_missed(g: pd.DataFrame, team: pd.Series, last_round: pd.Series) -> pd.Series:
    """player_id -> rounds in `g` in which his team played after his last game (a bye isn't a game)."""
    club_rounds = g[["team", "round_number"]].drop_duplicates()
    who = pd.DataFrame({"player_id": team.index, "team": team.to_numpy(), "last": last_round.to_numpy()})
    joined = who.merge(club_rounds, on="team")
    after = joined[joined["round_number"] > joined["last"]]
    return after.groupby("player_id").size().reindex(team.index, fill_value=0).astype(int)


def trend_rows(games: pd.DataFrame, season: int, after_round: int, window: int) -> pd.DataFrame:
    """Listed players' trends after `after_round` of `season`; after_round < 0 reads season - 1 as it finished.
    Listed: at least MIN_GAMES games and a season TOG average (his games of that season) of MIN_SEASON_TOG or more.
    Recent = mean of his last min(window, n) games. Season = mean of all n games so far plus, in-season while
    n < window + EXTRA_GAMES, his most recent window + EXTRA_GAMES - n games of last season (any club; `prior_games`
    says how many). Also `last_round` (round of his last game) and `games_missed` (his last club's games after it, up
    to the as-of round, or to the end of season - 1 pre-season). `games` sorted by player then date."""
    preseason = after_round < 0
    src = season - 1 if preseason else season
    g = games[games["season"] == src]
    if not preseason:
        g = g[g["round_number"] <= after_round]
    if g.empty:
        return _empty()
    grp = g.groupby("player_id", sort=False)
    n = grp.size()
    own_tog = grp["time_on_ground"].mean()
    recent_vals = grp.tail(window).groupby("player_id", sort=False)[list(MEASURES)].mean()
    prior = g.iloc[:0] if preseason else _prior_games(games, season - 1, window + EXTRA_GAMES - n)
    base = pd.concat([prior, g]) if len(prior) else g
    season_vals = base.groupby("player_id", sort=False)[list(MEASURES)].mean()
    prior_n = prior.groupby("player_id").size().reindex(n.index, fill_value=0).astype(int)
    team = grp["team"].last()
    last_round = grp["round_number"].last()
    missed = _games_missed(g, team, last_round)
    on_field = g[g["line"].isin(LINES)]
    line = on_field.groupby("player_id")["line"].agg(lambda s: s.value_counts().index[0])
    out = pd.DataFrame({"player_id": n.index, "team": team.reindex(n.index).to_numpy(), "games": n.to_numpy(),
                        "line": line.reindex(n.index).fillna("mid").to_numpy(), "prior_games": prior_n.to_numpy(),
                        "last_round": last_round.reindex(n.index).astype(int).to_numpy(),
                        "games_missed": missed.reindex(n.index).to_numpy()})
    for m in MEASURES:
        out[f"season_{m}"] = season_vals[m].reindex(n.index).to_numpy()
        out[f"recent_{m}"] = recent_vals[m].reindex(n.index).to_numpy()
    # In-season from his MIN_GAMES-th game (the baseline is topped up from last season); pre-season as before: the
    # whole of last season, at least window + EXTRA_GAMES games.
    min_games = window + EXTRA_GAMES if preseason else MIN_GAMES
    listed = (n.to_numpy() >= min_games) & (own_tog.reindex(n.index).to_numpy() >= MIN_SEASON_TOG)
    return out[listed].reset_index(drop=True)


def next_games_target(games: pd.DataFrame, season: int, after_round: int, ahead: int = AHEAD) -> pd.Series:
    """player_id -> his mean fantasy points over his next `ahead` games of the season after the round (only players
    with that many). `games` must be sorted by player then date (game_values is)."""
    g = games[(games["season"] == season) & (games["round_number"] > after_round)]
    agg = g.groupby("player_id", sort=False).head(ahead).groupby("player_id")["fantasy_points"].agg(["mean", "size"])
    return agg.loc[agg["size"] == ahead, "mean"]


def _num(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else float(v)


def measures_json(row) -> dict:
    """{measure: [season, recent]} for a trend row, None for missing values."""
    return {m: [_num(row[f"season_{m}"]), _num(row[f"recent_{m}"])] for m in MEASURES}
