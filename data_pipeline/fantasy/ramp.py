"""Return ramp-up (spec 5): a player's state before each of his club's home-and-away games (his first game of the
season at the club, a short break, a long absence and the games after it), the bucket a game falls in if he plays it,
and the fitted factor per bucket. Absences are counted in club games missed, never days; a bye is not a missed game.
Pure (save/load aside)."""
from dataclasses import dataclass, field, replace
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from fantasy.evaluate import MIN_Z, paired_diff
from fantasy.scoring import STATS

BUCKETS = ("first", "short", "long_1", "long_2", "long_3", "long_4_5")
BYE_DAYS = 11       # a club game this many days or more after the club's previous one follows a bye
LONG_MISSED = 3     # this many club games missed in a row is a long absence
RAMP_GAMES = 5      # games back covered after a long absence: 1st, 2nd, 3rd, 4th-5th
MIN_ROWS = 30       # a bucket with fewer fit rows keeps factor 1


@dataclass(frozen=True)
class RampState:
    started: bool = False   # he has played for this club this season
    run: int = 0            # club games missed in a row just before this one (capped at LONG_MISSED)
    since: int = 0          # games played since a long absence ended (1-4); 0: not in a ramp


def bucket_if_plays(state: RampState, after_bye: bool) -> str | None:
    if not state.started:
        return "first"
    if state.run >= LONG_MISSED:
        return "long_1"
    if state.since == 1:
        return "long_2"
    if state.since == 2:
        return "long_3"
    if state.since in (3, 4):
        return "long_4_5"
    if state.run > 0 or after_bye:
        return "short"
    return None


def advance(state: RampState, played: bool) -> RampState:
    """The state before his club's next game, after this one (played or missed)."""
    if not played:
        return replace(state, run=min(state.run + 1, LONG_MISSED)) if state.started else state
    if state.started and state.run >= LONG_MISSED:
        since = 1
    elif 1 <= state.since < RAMP_GAMES - 1:
        since = state.since + 1
    else:
        since = 0
    return RampState(True, 0, since)


def club_schedule(games: pd.DataFrame) -> pd.DataFrame:
    """One row per club per home-and-away game in `games` (played or upcoming): team, season, game_key, date and
    after_bye (the club's previous game this season was BYE_DAYS or more before; False for its first game)."""
    ha = games[~games["is_final"].astype(bool)]
    out = ha.drop_duplicates(["game_key", "team"])[["team", "season", "game_key", "date"]]
    out = out.sort_values(["date", "game_key"], kind="stable").reset_index(drop=True)
    gap = out.groupby(["team", "season"])["date"].diff().dt.days
    out["after_bye"] = (gap >= BYE_DAYS).to_numpy(bool)
    return out


def ramp_buckets(games: pd.DataFrame) -> pd.Series:
    """The bucket of every row if he plays that game (None: no ramp; finals None). Columns used: player_id, team,
    season, game_key, date, is_final, played. A club game he has no row for is a game he missed; an unplayed row (an
    upcoming game) is labelled and counted as not played."""
    out = pd.Series([None] * len(games), index=games.index, dtype=object)
    ha = games[~games["is_final"].astype(bool)]
    by_club = {key: g for key, g in ha.groupby(["team", "season"], sort=False)}
    for key, club in club_schedule(games).groupby(["team", "season"], sort=False):
        order = list(zip(club["game_key"], club["after_bye"]))
        for _, mine in by_club[key].groupby("player_id", sort=False):
            at = dict(zip(mine["game_key"], zip(mine.index, mine["played"].astype(bool))))
            state = RampState()
            for game_key, after_bye in order:
                idx, played = at.get(game_key, (None, False))
                if idx is not None:
                    out.at[idx] = bucket_if_plays(state, bool(after_bye))
                state = advance(state, played)
    return out


RAMP_PATH = Path(__file__).resolve().parent.parent / "data" / "fantasy_ramp.joblib"
SCALED = (*STATS, "expected_score", "p10", "p50", "p90")   # expected TOG is left as the model gave it


@dataclass(frozen=True)
class RampTable:
    factors: dict[str, float]               # bucket -> multiplier on the expected score (missing: 1.0)
    adopted: bool = True                    # False: the gate failed, every factor reads 1.0
    report: dict = field(default_factory=dict)

    def factor(self, bucket) -> float:
        if not self.adopted or bucket is None:
            return 1.0
        return float(self.factors.get(bucket, 1.0))

    def multipliers(self, buckets: pd.Series) -> np.ndarray:
        return np.array([self.factor(b) for b in buckets], float)


NO_RAMP = RampTable({}, adopted=False)


def fit_ramp(buckets, expected, actual, min_z: float = MIN_Z) -> RampTable:
    """Per bucket: (sum actual / sum expected in the bucket) / (the same over games with no bucket), so the overall
    bias stays out. A bucket keeps its factor only if it is below 1 by >= min_z standard errors (else 1.0)."""
    b = pd.Series(list(buckets), dtype=object)
    e, a = np.asarray(expected, float), np.asarray(actual, float)
    base = b.isna().to_numpy()
    r0 = a[base].sum() / e[base].sum()
    factors, report = {}, {}
    for name in BUCKETS:
        m = (b == name).to_numpy()
        n = int(m.sum())
        if n < MIN_ROWS:
            factors[name], report[name] = 1.0, {"rows": n, "kept": False}
            continue
        ratio = a[m].sum() / e[m].sum() / r0
        resid = a[m] - ratio * r0 * e[m]
        se = float(resid.std(ddof=1) / np.sqrt(n) / (r0 * e[m].mean()))
        kept = bool(1.0 - ratio >= min_z * se)
        factors[name] = float(ratio) if kept else 1.0
        report[name] = {"rows": n, "raw": float(ratio), "se": se, "kept": kept}
    return RampTable(factors, True, {"base_ratio": float(r0), "buckets": report})


def gate_ramp(table: RampTable, buckets, expected, actual, min_z: float = MIN_Z) -> tuple[bool, dict]:
    """On games in any bucket: the ramped expected score must beat the plain one on absolute error by >= min_z SE,
    and no bucket may be worse by more than 1 SE."""
    b = pd.Series(list(buckets), dtype=object)
    e, a = np.asarray(expected, float), np.asarray(actual, float)
    mult = replace(table, adopted=True).multipliers(b)
    inb = b.notna().to_numpy()
    diff, se = paired_diff(e[inb] * mult[inb], e[inb], a[inb])
    per = {}
    for name in BUCKETS:
        m = (b == name).to_numpy()
        if m.sum() >= 2:
            d, s = paired_diff(e[m] * mult[m], e[m], a[m])
            per[name] = {"rows": int(m.sum()), "diff": d, "se": s}
    passed = bool(diff < -min_z * se and all(v["diff"] <= v["se"] for v in per.values()))
    return passed, {"diff": diff, "se": se, "buckets": per, "passed": passed}


def apply_ramp(preds: pd.DataFrame, mult: np.ndarray) -> pd.DataFrame:
    """FantasyModel.predict output with the stats, expected score and percentiles scaled by `mult` (row order)."""
    out = preds.copy()
    for col in SCALED:
        if col in out:
            out[col] = out[col].to_numpy(float) * mult
    return out


def save_ramp(table: RampTable, path: Path = RAMP_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(table, path)


def load_ramp(path: Path = RAMP_PATH) -> RampTable:
    """The fitted table, or NO_RAMP when it hasn't been fitted (fit_fantasy_ramp.py)."""
    return joblib.load(path) if path.exists() else NO_RAMP
