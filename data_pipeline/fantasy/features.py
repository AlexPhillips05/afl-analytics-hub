"""Fantasy model features. Pure. Every feature of a row uses only the player's (or the teams') earlier games, so the
same code serves training rows and upcoming fixtures (rows with played = False and no stats)."""
from collections import deque
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fantasy.absences import absence_columns, part_columns
from fantasy.load import LINES, bench_era, position_group, quarter_factor
from fantasy.scoring import STATS

EPS = 1e-3                 # added before taking logs of rates
DEFAULT_TOG = 75.0         # expected-TOG fill for a player with no earlier game
LOW_TOG = 50.0             # a game under this TOG counts towards low_tog_share
LOW_TOG_HALF_LIFE = 8.0
RUCK_WINDOW = 5            # first-choice ruck = most hitouts over the team's previous this-many games
LINE_GROUPS = (*LINES, "bench")   # "bench": no on-field position named yet


@dataclass(frozen=True)
class FeatureSettings:
    short_half_life: float = 3.0
    long_half_life: float = 12.0
    tog_half_life: float = 4.0
    share_half_life: float = 3.0
    concession_half_life: float = 10.0
    baseline_half_life: float = 8.0
    prior_tog: float = 400.0      # weight of the role prior in a career rate, in TOG points (~5 games)
    parts: tuple[str, ...] = ()   # fantasy.absences parts the models use (none in files from before 2026-12-28)


OWN_POSITION_COLUMNS = ["is_bench", "is_sub", "is_emergency", *[f"line_{g}" for g in LINE_GROUPS]]
COMMON_COLUMNS = [*OWN_POSITION_COLUMNS, "era_sub", "era_five", "is_final", "is_home", "team_win_prob", "log_games",
                  "years_since_debut", "no_history", "tog_ewm", "low_tog_share", "hitout_share", "kick_in_share",
                  "cba_share", "shares_known", "ruck_absent"]
TOG_COLUMNS = [*OWN_POSITION_COLUMNS, "era_sub", "era_five", "is_final", "log_games", "no_history", "tog_ewm",
               "low_tog_share", "cba_share", "shares_known"]


def stat_columns(stat: str) -> list[str]:
    return [f"short_{stat}", f"long_{stat}", f"career_{stat}", f"league_{stat}", f"opp_{stat}"]


def rate_columns(stat: str, parts=()) -> list[str]:
    return COMMON_COLUMNS + part_columns(parts) + stat_columns(stat)


def tog_columns(parts=()) -> list[str]:
    return TOG_COLUMNS + part_columns(parts)


def direct_columns(parts=()) -> list[str]:
    return DIRECT_COLUMNS + part_columns(parts)


DIRECT_COLUMNS = COMMON_COLUMNS + [c for s in STATS for c in stat_columns(s)] + ["fp_short", "fp_long", "fp_base"]


def matrix(features: pd.DataFrame, columns: list[str]) -> np.ndarray:
    return features[columns].astype(float).fillna(0.0).to_numpy()


def _prior_ewm(values: pd.Series, keys: pd.Series, half_life: float) -> pd.Series:
    """EWMA of each key's earlier values (the row's own value excluded); NaN with no earlier value. Rows must be in
    chronological order within each key."""
    shifted = values.groupby(keys, sort=False).shift(1)
    ewm = shifted.groupby(keys, sort=False).ewm(halflife=half_life, min_periods=1).mean()
    return ewm.reset_index(level=0, drop=True).reindex(values.index)


def own_position_columns(position: pd.Series, prior_line: pd.Series) -> pd.DataFrame:
    """Row-own positional features. A bench or emergency player takes the line of their last on-field position;
    with none, "bench"."""
    group = position.map(position_group)
    line = group.where(group.isin(LINES), prior_line).fillna("bench")
    out = pd.DataFrame(index=position.index)
    out["is_bench"] = (group == "bench").astype(float)
    out["is_sub"] = (position == "SUB").astype(float)
    out["is_emergency"] = (group == "emergency").astype(float)
    for g in LINE_GROUPS:
        out[f"line_{g}"] = (line == g).astype(float)
    out["line"] = line
    return out


def _prior_season_rates(g: pd.DataFrame, by_line: bool) -> pd.DataFrame:
    """Per row: each stat's rate per exposure point over the latest earlier season with data (by line if by_line).
    The first season (2012) has no earlier one and uses its own: it is a warm-up season, never validated."""
    keys = ["season", "line"] if by_line else ["season"]
    played = g[g["exposure"].notna()]
    sums = played.groupby(keys)[[*STATS, "exposure"]].sum()
    rates = sums[list(STATS)].div(sums["exposure"], axis=0)
    available = sorted(played["season"].unique())
    source = {s: max([a for a in available if a < s], default=available[0]) for s in g["season"].unique()}
    src = g["season"].map(source)
    idx = pd.MultiIndex.from_arrays([src, g["line"]]) if by_line else pd.Index(src)
    out = rates.reindex(idx)
    out.index = g.index
    return out


def _ruck_absent(g: pd.DataFrame) -> pd.Series:
    """1 when the team's first-choice ruck (most hitouts over its previous RUCK_WINDOW games) isn't in this game."""
    played = g[g["played"]]
    hitouts = {key: dict(zip(sub["player_id"], sub["hitouts"].fillna(0.0)))
               for key, sub in played.groupby(["game_key", "team"], sort=False)}
    named = g[g["position"].map(position_group) != "emergency"]  # an emergency is not in the team
    players = {key: set(sub) for key, sub in named.groupby(["game_key", "team"], sort=False)["player_id"]}
    team_games = g.drop_duplicates(["game_key", "team"])[["game_key", "team", "date"]]
    absent = {}
    for team, rows in team_games.groupby("team", sort=False):
        recent = deque(maxlen=RUCK_WINDOW)
        for key in rows.sort_values("date", kind="stable")["game_key"]:
            totals: dict[str, float] = {}
            for game in recent:
                for pid, h in game.items():
                    totals[pid] = totals.get(pid, 0.0) + h
            ruck = max(totals, key=totals.get) if totals and max(totals.values()) > 0 else None
            absent[(key, team)] = float(ruck is not None and ruck not in players.get((key, team), set()))
            if (key, team) in hitouts:
                recent.append(hitouts[(key, team)])
    return pd.Series([absent[k] for k in zip(g["game_key"], g["team"])], index=g.index)


def _concession(g: pd.DataFrame, line_rates: pd.DataFrame, half_life: float) -> pd.DataFrame:
    """opp_<stat>: log of how much of each stat the opponent has recently conceded per exposure point to players of
    this row's line, relative to the league's line rate (0 = average, also with no history)."""
    data = g[["game_key", "opponent", "line", "date", *STATS, "exposure"]].copy()
    data.loc[data["exposure"].isna(), list(STATS)] = np.nan
    keys = ["game_key", "opponent", "line"]
    sums = data.groupby(keys, sort=False)[[*STATS, "exposure"]].sum(min_count=1)
    dates = data.groupby(keys, sort=False)["date"].first()
    t = sums.join(dates).reset_index().sort_values(["date", "game_key"], kind="stable")
    group = t["opponent"].astype(str) + "|" + t["line"].astype(str)
    exposure = _prior_ewm(t["exposure"], group, half_life)
    for s in STATS:
        t[f"rate_{s}"] = _prior_ewm(t[s], group, half_life) / exposure
    t = t.set_index(keys)
    idx = pd.MultiIndex.from_arrays([g["game_key"], g["opponent"], g["line"]])
    rates = t[[f"rate_{s}" for s in STATS]].reindex(idx)
    rates.index = g.index
    return pd.DataFrame({f"opp_{s}": np.log((rates[f"rate_{s}"] + EPS) / (line_rates[s] + EPS)).fillna(0.0)
                         for s in STATS}, index=g.index)


def build_features(games: pd.DataFrame, settings: FeatureSettings = FeatureSettings()) -> pd.DataFrame:
    """GAME_COLUMNS rows (played and upcoming) -> the same rows with every feature added (same index and order)."""
    g = games.sort_values(["date", "game_key", "team", "player_id"], kind="stable").copy()
    g["played"] = g["played"].astype(bool)
    player = g["player_id"]

    # Position and era
    group = g["position"].map(position_group)
    on_field = group.where(group.isin(LINES))
    g["prior_line"] = on_field.groupby(player, sort=False).shift(1).groupby(player, sort=False).ffill()
    g = pd.concat([g, own_position_columns(g["position"], g["prior_line"])], axis=1)
    era = g["season"].map(bench_era)
    g["era_sub"] = (era == 1).astype(float)
    g["era_five"] = (era == 2).astype(float)
    g["quarter_factor"] = g["season"].map(quarter_factor).astype(float)
    g["is_final"] = g["is_final"].astype(float)
    g["is_home"] = g["is_home"].astype(float)
    g["team_win_prob"] = g["team_win_prob"].astype(float).fillna(0.5)

    # Exposure: TOG (%) x game length, only for played games with a real TOG
    tog = g["time_on_ground"].where(g["played"] & (g["time_on_ground"] >= 1))
    g["exposure"] = tog * g["quarter_factor"]

    # Experience
    played_int = g["played"].astype(int)
    g["games_played"] = played_int.groupby(player, sort=False).cumsum() - played_int
    g["log_games"] = np.log1p(g["games_played"])
    g["no_history"] = (g["games_played"] == 0).astype(float)
    g["years_since_debut"] = (g["season"] - g.groupby("player_id")["season"].transform("min")).astype(float)

    # TOG history
    g["tog_ewm"] = _prior_ewm(tog, player, settings.tog_half_life).fillna(DEFAULT_TOG)
    low = (tog < LOW_TOG).astype(float).where(tog.notna())
    g["low_tog_share"] = _prior_ewm(low, player, LOW_TOG_HALF_LIFE).fillna(0.0)

    # League and line rates (previous season), then player form per stat
    league = _prior_season_rates(g, by_line=False)
    line_rates = _prior_season_rates(g, by_line=True).fillna(league)
    exposure = g["exposure"]
    exposure_sum = exposure.fillna(0.0).groupby(player, sort=False).cumsum() - exposure.fillna(0.0)
    for s in STATS:
        count = g[s].where(exposure.notna())
        count_sum = count.fillna(0.0).groupby(player, sort=False).cumsum() - count.fillna(0.0)
        career = (count_sum + settings.prior_tog * line_rates[s]) / (exposure_sum + settings.prior_tog)
        short = (_prior_ewm(count, player, settings.short_half_life)
                 / _prior_ewm(exposure, player, settings.short_half_life))
        long = (_prior_ewm(count, player, settings.long_half_life)
                / _prior_ewm(exposure, player, settings.long_half_life))
        g[f"career_{s}"] = np.log(career + EPS)
        g[f"short_{s}"] = np.log(short.fillna(career) + EPS)
        g[f"long_{s}"] = np.log(long.fillna(career) + EPS)
        g[f"league_{s}"] = np.log(league[s] + EPS)

    # Role shares (kick-ins and CBAs exist from 2021: NaN before, so shares_known = 0)
    team_game = [g["game_key"], g["team"]]
    for col, name in (("hitouts", "hitout_share"), ("kick_ins", "kick_in_share"),
                      ("centre_bounce_attendances", "cba_share"), ("clearances", "cl_share")):
        value = g[col].where(g["played"])
        total = value.groupby(team_game).transform("sum").replace(0.0, np.nan)
        g[name] = _prior_ewm(value / total, player, settings.share_half_life)
    g["shares_known"] = g["cba_share"].notna().astype(float)
    for name in ("hitout_share", "kick_in_share", "cba_share", "cl_share"):
        g[name] = g[name].fillna(0.0)
    g = pd.concat([g, absence_columns(g)], axis=1)

    g["ruck_absent"] = _ruck_absent(g)
    g = pd.concat([g, _concession(g, line_rates, settings.concession_half_life)], axis=1)

    # Fantasy-score form: the baseline and the direct model's inputs (NaN with no history)
    fp = g["fantasy_points"].where(g["played"])
    g["fp_base"] = _prior_ewm(fp, player, settings.baseline_half_life)
    g["fp_short"] = _prior_ewm(fp, player, settings.short_half_life)
    g["fp_long"] = _prior_ewm(fp, player, settings.long_half_life)
    return g.loc[games.index]


def with_previous_positions(features: pd.DataFrame) -> pd.DataFrame:
    """The same rows with each row's own-position columns rebuilt from the player's previous named position (what is
    known before team sheets); a player's first game keeps its named position. Other features are unchanged."""
    order = features.sort_values(["date", "game_key", "team", "player_id"], kind="stable")
    previous = order.groupby("player_id", sort=False)["position"].shift(1).fillna(order["position"])
    own = own_position_columns(previous, order["prior_line"])
    out = features.copy()
    out.loc[own.index, own.columns] = own
    return out
