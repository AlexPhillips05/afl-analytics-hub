"""Replay: projections at every as-of point of past seasons from as-of data only, compared with what happened.
Pure (the script supplies data)."""
import numpy as np
import pandas as pd
from scipy.stats import spearmanr

from elo.engine import EloEngine
from fantasy_projection.availability import club_games
from fantasy_projection.between import PLAYER_COLUMNS
from fantasy_projection.development import BAND_LABELS, age_band
from fantasy_projection.season import adjusted_expected, rest_average
from fantasy_projection.simulate import simulate_season

AVAILABILITY_FIT = tuple(range(2013, 2019))
AVAILABILITY_VAL = tuple(range(2019, 2022))
FIT_SEASONS = tuple(range(2015, 2022))
AGE_FIT = tuple(range(2015, 2019))
AGE_GATE = tuple(range(2019, 2022))
REPLAY_SEASONS = tuple(range(2022, 2027))
SIGMA_GRID = (0.0, 0.04, 0.08, 0.12, 0.16, 0.20)
TAU_GRID = (0.0, 0.5, 1.0, 1.5, 2.0, 2.5)
TARGET_COVERAGE = 0.8
MIN_REST_GAMES = 3        # rest-of-season average scored for players with at least this many remaining games
MIN_SEASON_GAMES = 10     # season-average coverage and rank for players with at least this many games


def season_schedule(games: pd.DataFrame, season: int, as_of, win_probs: dict[str, float]) -> pd.DataFrame:
    """The season's home-and-away games played after `as_of` (by date, so a postponed game is still to come), as a
    schedule (game_key = match id)."""
    s = games[(games["season"] == season) & ~games["is_final"].astype(bool) & (games["date"] > pd.Timestamp(as_of))]
    home = s[s["is_home"].astype(bool)].drop_duplicates("game_key")
    out = pd.DataFrame({"game_key": home["game_key"], "season": season, "round_number": home["round_number"],
                        "date": home["date"], "home_team": home["team"], "away_team": home["opponent"],
                        "home_win_prob": home["game_key"].map(win_probs).astype(float)})
    return out.sort_values(["date", "game_key"]).reset_index(drop=True)


def actuals(games: pd.DataFrame, season: int, as_of) -> pd.DataFrame:
    """Per player: home-and-away games and points after as_of (rest) and in the whole season."""
    s = games[(games["season"] == season) & ~games["is_final"].astype(bool)]
    rest = s[s["date"] > pd.Timestamp(as_of)]
    out = s.groupby("player_id")["fantasy_points"].agg(season_points="sum", season_games="count")
    r = rest.groupby("player_id")["fantasy_points"].agg(rest_points="sum", rest_games="count")
    return out.join(r, how="left").fillna({"rest_points": 0.0, "rest_games": 0}).reset_index()


def naive(games: pd.DataFrame, season: int, as_of, states: pd.DataFrame, debut_mean: float) -> pd.DataFrame:
    """Naive baselines: rest average = games-weighted blend of this season's and last season's averages (debut mean
    with neither); games = selection share x the club's remaining games."""
    hist = games[(games["date"] <= pd.Timestamp(as_of)) & ~games["is_final"].astype(bool)]
    this = hist[hist["season"] == season].groupby("player_id")["fantasy_points"].agg(["sum", "count"])
    last = hist[hist["season"] == season - 1].groupby("player_id")["fantasy_points"].agg(["sum", "count"])
    both = this.add(last, fill_value=0)
    cg = club_games(games)
    remaining = cg[(cg["season"] == season) & (cg["date"] > pd.Timestamp(as_of))].groupby("team").size()
    out = states[["player_id", "team", "share"]].copy()
    avg = out["player_id"].map(both["sum"] / both["count"])
    out["naive_rest_avg"] = avg.fillna(debut_mean)
    out["naive_games"] = out["share"] * out["team"].map(remaining).fillna(0)
    return out[["player_id", "naive_rest_avg", "naive_games"]]


CHANCE_BANDS = (0.0, 0.2, 0.4, 0.6, 0.8, 1.0001)
MIN_BAND, BAND_TOLERANCE, COUNT_TOLERANCE = 30, 0.10, 0.20


def chance_100_check(rows: pd.DataFrame) -> dict:
    """Pre-season chances of averaging 100+ against what happened, for players with 10+ games: the expected number
    within 20% of the real one, and every 20-point band with 30+ players within 10 points."""
    pre = rows[(rows["after_round"] < 0) & (rows["season_games"] >= MIN_SEASON_GAMES) & rows["p_avg_100"].notna()]
    p = pre["p_avg_100"].to_numpy(float)
    hit = (pre["season_points"] / pre["season_games"] >= 100).to_numpy()
    bands = []
    for lo, hi in zip(CHANCE_BANDS[:-1], CHANCE_BANDS[1:]):
        b = (p >= lo) & (p < hi)
        if b.any():
            bands.append({"from": lo, "players": int(b.sum()), "predicted": float(p[b].mean()),
                          "actual": float(hit[b].mean())})
    ok = all(abs(b["predicted"] - b["actual"]) <= BAND_TOLERANCE for b in bands if b["players"] >= MIN_BAND)
    count_ok = bool(hit.sum()) and abs(p.sum() / hit.sum() - 1) <= COUNT_TOLERANCE
    return {"expected": float(p.sum()), "actual": int(hit.sum()), "bands": bands, "passed": bool(ok and count_ok)}


def bucket(after_round: int) -> str:
    if after_round < 0:
        return "pre"
    return "R0-6" if after_round <= 6 else ("R7-15" if after_round <= 15 else "R16+")


def metrics(rows: pd.DataFrame) -> dict[str, dict]:
    """Per bucket (and "all"): rest-average and games MAE vs naive, season average / total coverage, season-average
    rank correlation, and (pre-season) top-50 overlap."""
    out = {}
    rows = rows.assign(bucket=rows["after_round"].map(bucket))
    for name, g in [*rows.groupby("bucket"), ("all", rows)]:
        rest = g[(g["rest_games"] >= MIN_REST_GAMES) & g["expected_rest_avg"].notna() & g["naive_rest_avg"].notna()]
        actual_rest = rest["rest_points"] / rest["rest_games"]
        full = g[g["season_games"] >= MIN_SEASON_GAMES]
        played = g[g["season_games"] >= 1]
        actual_avg = full["season_points"] / full["season_games"]
        rank = [spearmanr(x["expected_season_avg"], x["season_points"] / x["season_games"]).statistic
                for _, x in full.groupby(["season", "after_round"]) if len(x) >= 20] if "season" in full else []
        if not rank and len(full) >= 3:
            rank = [spearmanr(full["expected_season_avg"], actual_avg).statistic]
        m = {"rows": int(len(g)),
             "rest_avg_mae": float(np.mean(np.abs(rest["expected_rest_avg"] - actual_rest))),
             "naive_rest_avg_mae": float(np.mean(np.abs(rest["naive_rest_avg"] - actual_rest))),
             "games_mae": float(np.mean(np.abs(g["expected_games_remaining"] - g["rest_games"]))),
             "naive_games_mae": float(np.mean(np.abs(g["naive_games"] - g["rest_games"]))),
             "avg_coverage": float(np.mean((actual_avg >= full["season_avg_p10"])
                                           & (actual_avg <= full["season_avg_p90"]))),
             "total_coverage": float(np.mean((played["season_points"] >= played["season_total_p10"])
                                             & (played["season_points"] <= played["season_total_p90"]))),
             "rank_corr": float(np.nanmean(rank)) if rank else float("nan")}
        if name == "pre" and "season" in g:
            overlaps = []
            for season, x in g.groupby("season"):
                top_pred = set(x.nlargest(50, "expected_season_avg")["player_id"])
                f = full[full["season"] == season]
                top_act = set(f.assign(a=f["season_points"] / f["season_games"]).nlargest(50, "a")["player_id"])
                overlaps.append(len(top_pred & top_act))
            m["top50_overlap"] = float(np.mean(overlaps)) if overlaps else float("nan")
        out[name] = m
    return out


def choose_sigma(records: list[tuple], adjust, grid=SIGMA_GRID, seed: int = 0, tau: float = 0.0
                 ) -> tuple[float, dict]:
    """records: (SeasonInputs, actuals frame) per as-of point. The sigma whose pooled 10-90% coverage of the actual
    season average (players with >= MIN_SEASON_GAMES) is closest to TARGET_COVERAGE (with availability offset tau)."""
    coverage = {}
    for sigma in grid:
        hit = n = 0
        for inputs, act in records:
            p = inputs.players
            mult = adjust.for_players(p)[:, None]
            sim = simulate_season(p["points_so_far"].to_numpy(), p["games_so_far"].to_numpy(),
                                  adjusted_expected(inputs, adjust)[0], inputs.sd * mult, inputs.chance, sigma,
                                  500, seed, tau)
            a = p[["player_id"]].merge(act, on="player_id", how="left")
            ok = (a["season_games"] >= MIN_SEASON_GAMES).to_numpy()
            avg = (a["season_points"] / a["season_games"]).to_numpy()
            hit += int(((avg >= sim["avg_p10"]) & (avg <= sim["avg_p90"]))[ok].sum())
            n += int(ok.sum())
        coverage[sigma] = hit / n if n else float("nan")
    best = min(coverage, key=lambda s: abs(coverage[s] - TARGET_COVERAGE))
    return best, coverage


def choose_tau(records: list[tuple], adjust, sigma: float, grid=TAU_GRID, seed: int = 0) -> tuple[float, dict]:
    """The availability offset tau whose pooled 10-90% coverage of the actual season total (players with a game) is
    closest to TARGET_COVERAGE; coverage reported for every point and pre-season alone."""
    coverage = {}
    for tau in grid:
        hit = n = pre_hit = pre_n = 0
        for inputs, act in records:
            p = inputs.players
            mult = adjust.for_players(p)[:, None]
            sim = simulate_season(p["points_so_far"].to_numpy(), p["games_so_far"].to_numpy(),
                                  adjusted_expected(inputs, adjust)[0], inputs.sd * mult, inputs.chance, sigma,
                                  500, seed, tau)
            a = p[["player_id"]].merge(act, on="player_id", how="left")
            ok = (a["season_games"] >= 1).to_numpy()
            total = a["season_points"].to_numpy()
            inside = ((total >= sim["total_p10"]) & (total <= sim["total_p90"]))[ok]
            hit, n = hit + int(inside.sum()), n + int(ok.sum())
            if inputs.after_round < 0:
                pre_hit, pre_n = pre_hit + int(inside.sum()), pre_n + int(ok.sum())
        coverage[tau] = {"all": hit / n if n else float("nan"), "pre": pre_hit / pre_n if pre_n else float("nan")}
    best = min(coverage, key=lambda t: abs(coverage[t]["all"] - TARGET_COVERAGE))
    return best, coverage


class FrozenElo:
    """Win probabilities from an Elo engine holding only matches dated <= as_of (what the live system would know).
    One engine advances through matches in date order as as_of increases; going backwards rebuilds it."""

    def __init__(self, matches, config):
        self.matches = sorted(matches, key=lambda m: (pd.Timestamp(m.date), m.match_id or ""))
        self.dates = [pd.Timestamp(m.date) for m in self.matches]
        self.venues = {m.match_id: m.venue for m in self.matches}
        self.config = config
        self._reset()

    def _reset(self):
        self.engine, self.pos, self.as_of = EloEngine(self.config), 0, None

    def probs(self, as_of, games: pd.DataFrame) -> dict[str, float]:
        as_of = pd.Timestamp(as_of)
        if self.as_of is not None and as_of < self.as_of:
            self._reset()
        end = self.pos
        while end < len(self.matches) and self.dates[end] <= as_of:
            end += 1
        if end > self.pos:
            self.engine.process_matches(self.matches[self.pos:end])
            self.pos = end
        self.as_of = as_of
        return {str(r.game_key): self.engine.predict(r.home_team, r.away_team, self.venues.get(r.game_key),
                                                     int(r.season))["expected_home_win_prob"]
                for r in games.itertuples()}


def frozen_win_probs(matches, config, as_of, games: pd.DataFrame) -> dict[str, float]:
    """game_key -> home win probability for `games` from Elo built on matches dated <= as_of only."""
    return FrozenElo(matches, config).probs(as_of, games)


TOP_NS = (10, 20, 40)


def rest_frame(records) -> pd.DataFrame:
    """One row per player x as-of point (records: (SeasonInputs, actuals, ...)): the projected rest-of-season average
    before any player adjustment (chance-weighted), the columns the adjustments read, and the actual rest average.
    Only players with >= MIN_REST_GAMES games after the point."""
    parts = []
    for rec in records:
        inputs, act = rec[0], rec[1]
        p = inputs.players
        frame = p[["player_id", "age", "established", "form_gap", "games_so_far", "proj_avg", *PLAYER_COLUMNS]].assign(
            season=inputs.season, after_round=inputs.after_round,
            projected=rest_average(inputs.chance, inputs.expected))
        parts.append(frame.merge(act, on="player_id", how="left"))
    fr = pd.concat(parts, ignore_index=True)
    fr = fr[(fr["rest_games"] >= MIN_REST_GAMES) & fr["projected"].notna()]
    return fr.assign(actual=fr["rest_points"] / fr["rest_games"])


def preseason_breakdown(rows: pd.DataFrame) -> dict:
    """Pre-season rows of players with >= MIN_SEASON_GAMES games: actual minus projected season average (bias) and its
    MAE per age band x established, and the bias of each season's top 10 / 20 / 40 by projection."""
    pre = rows[(rows["after_round"] < 0) & (rows["season_games"] >= MIN_SEASON_GAMES)]
    pre = pre.assign(err=pre["season_points"] / pre["season_games"] - pre["expected_season_avg"],
                     band=age_band(pre["age"]))
    cells = {}
    for (band, est), g in pre.groupby(["band", "established"]):
        cells[f"{BAND_LABELS[band]}/{'established' if est else 'fringe'}"] = {
            "rows": int(len(g)), "bias": float(g["err"].mean()), "mae": float(g["err"].abs().mean())}
    top = {}
    for n in TOP_NS:
        t = pre.sort_values("expected_season_avg", ascending=False).groupby("season").head(n)
        top[str(n)] = {"rows": int(len(t)), "bias": float(t["err"].mean()),
                       "se": float(t["err"].std(ddof=1) / np.sqrt(len(t))) if len(t) > 1 else float("nan")}
    return {"cells": cells, "top": top}
