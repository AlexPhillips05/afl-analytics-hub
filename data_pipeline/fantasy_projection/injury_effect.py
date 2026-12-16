"""The injury list's effect on chance of playing (spec 4): an empirical table P(plays | return kind, games ahead
relative to the estimate), fitted on injury-list snapshots against who actually played, which replaces the
chance-of-playing model's chance for the games an estimate covers. Pure.

Buckets (h = his club's games ahead of the snapshot, 1 = the next):
- test: h 1, h 2 (then the model's chance)
- tbc: h 1, h 2-3, h 4+ (no estimate: never handed back)
- weeks lo-hi: h <= lo (out), lo < h <= hi (the range), h = hi + 1 (just after; then the model's chance)
- season: every h

A snapshot applies for STALE_DAYS after its date, and only to its own season.
"""
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

STALE_DAYS = 10
MAX_H = 12                # games ahead looked at when fitting (later games are model-only for every kind but tbc/season)
SHRINK = 25.0             # pseudo-games pulling a bucket's rate toward its kind's pooled rate
BUCKETS = ("test:1", "test:2", "tbc:1", "tbc:2-3", "tbc:4+", "weeks:out", "weeks:range", "weeks:after", "season")


def bucket(kind: str, lo, hi, h: int) -> str | None:
    """The table bucket of game h for a report, or None where the model's chance stands."""
    if kind == "test":
        return "test:1" if h == 1 else "test:2" if h == 2 else None
    if kind == "tbc":
        return "tbc:1" if h == 1 else "tbc:2-3" if h <= 3 else "tbc:4+"
    if kind == "weeks" and pd.notna(lo) and pd.notna(hi):
        lo, hi = int(lo), int(hi)
        return "weeks:out" if h <= lo else "weeks:range" if h <= hi else "weeks:after" if h == hi + 1 else None
    if kind == "season":
        return "season"
    return None


@dataclass
class InjuryTable:
    rates: dict[str, float] = field(default_factory=dict)
    counts: dict[str, int] = field(default_factory=dict)

    def chance(self, kind: str, lo, hi, h: int) -> float | None:
        b = bucket(kind, lo, hi, h)
        return self.rates.get(b) if b is not None else None


@dataclass
class InjuryInput:
    """The injury list as the projection uses it: the reports in force (current_reports) and the fitted table."""
    reports: pd.DataFrame
    table: InjuryTable


def fit_table(rows: pd.DataFrame) -> InjuryTable:
    """rows: one per listed player x game ahead, with `bucket` and `played` (0/1). Each bucket's rate is shrunk toward
    its kind's pooled rate by SHRINK pseudo-games."""
    rows = rows.dropna(subset=["bucket"])
    kind = rows["bucket"].str.split(":").str[0]
    pooled = rows.groupby(kind)["played"].mean()
    rates, counts = {}, {}
    for b, g in rows.groupby("bucket"):
        prior = pooled[b.split(":")[0]]
        rates[b] = float((g["played"].sum() + SHRINK * prior) / (len(g) + SHRINK))
        counts[b] = int(len(g))
    return InjuryTable(rates, counts)


def current_reports(reports: pd.DataFrame, as_of, season: int) -> pd.DataFrame:
    """The reports in force on `as_of`: the season's latest snapshot dated on or before it, if no more than STALE_DAYS
    old (none otherwise)."""
    as_of = pd.Timestamp(as_of)
    s = reports[(reports["season"] == season) & (reports["updated_date"] <= as_of)]
    if s.empty:
        return s
    latest = s["updated_date"].max()
    if (as_of - latest).days > STALE_DAYS:
        return s.iloc[0:0]
    return s[s["updated_date"] == latest]


def injury_input(reports: pd.DataFrame, as_of, season: int, table: "InjuryTable | None") -> "InjuryInput | None":
    """The projection's injury input on `as_of`: the reports in force and the table (None without a table)."""
    if table is None:
        return None
    return InjuryInput(current_reports(reports, as_of, season), table)


def apply_table(chances: pd.DataFrame, reports: pd.DataFrame, table: InjuryTable) -> pd.DataFrame:
    """chances: player_id, game_key, h, chance -> the same with each listed player's covered games set from the table
    (and `injury_bucket` where it applied)."""
    out = chances.assign(injury_bucket=None)
    if reports.empty or not table.rates:
        return out
    listed = reports.drop_duplicates("player_id").set_index("player_id")
    mask = out["player_id"].isin(listed.index)
    sub = out[mask]
    rep = listed.loc[sub["player_id"]]
    buckets = [bucket(k, lo, hi, int(h)) for k, lo, hi, h in zip(rep["kind"], rep["weeks_lo"], rep["weeks_hi"],
                                                                   sub["h"])]
    new = np.array([table.rates.get(b, c) if b is not None else c for b, c in zip(buckets, sub["chance"])], float)
    out.loc[mask, "chance"] = new
    out.loc[mask, "injury_bucket"] = buckets
    return out


def table_rows(reports: pd.DataFrame, cg: pd.DataFrame, played: set[tuple[str, str]]) -> pd.DataFrame:
    """Training rows from snapshots: each listed player x his club's next MAX_H home-and-away games of the snapshot's
    season (after its date): season, updated_date, player_id, h, game_key, bucket, played.
    `cg`: club games (team, season, game_key, date); `played`: (game_key, player_id) pairs."""
    parts = []
    for (season, day), snap in reports.groupby(["season", "updated_date"]):
        ahead = cg[(cg["season"] == season) & (cg["date"] > day)].copy()
        ahead["h"] = ahead.groupby("team").cumcount() + 1
        ahead = ahead[ahead["h"] <= MAX_H]
        fr = snap.merge(ahead[["team", "game_key", "h"]], on="team")
        if fr.empty:
            continue
        fr["bucket"] = [bucket(k, lo, hi, int(h)) for k, lo, hi, h in zip(fr["kind"], fr["weeks_lo"], fr["weeks_hi"],
                                                                         fr["h"])]
        fr["played"] = [int((g, p) in played) for g, p in zip(fr["game_key"], fr["player_id"])]
        parts.append(fr[["season", "updated_date", "player_id", "team", "h", "game_key", "bucket", "played"]])
    return pd.concat(parts, ignore_index=True) if parts else pd.DataFrame(
        columns=["season", "updated_date", "player_id", "team", "h", "game_key", "bucket", "played"])


def evaluate(rows: pd.DataFrame, table: InjuryTable) -> dict:
    """rows: table_rows plus `base` (the chance-of-playing model's chance without the list). On the rows a bucket
    covers: mean log loss of the model alone and with the table, the paired difference and its standard error, and per
    bucket the actual play rate against both."""
    rows = rows.dropna(subset=["bucket"])
    if rows.empty:
        return {"rows": 0}
    y = rows["played"].to_numpy(float)
    clip = lambda p: np.clip(np.asarray(p, float), 1e-6, 1 - 1e-6)
    loss = lambda p: -(y * np.log(clip(p)) + (1 - y) * np.log(1 - clip(p)))
    with_table = rows["bucket"].map(table.rates).to_numpy(float)
    base, tab = loss(rows["base"]), loss(with_table)
    diff = tab - base
    per = rows.assign(table=with_table).groupby("bucket").agg(rows=("played", "size"), actual=("played", "mean"),
                                                              model=("base", "mean"), table=("table", "mean"))
    return {"rows": int(len(rows)), "model_log_loss": float(base.mean()), "table_log_loss": float(tab.mean()),
            "diff": float(diff.mean()), "se": float(diff.std(ddof=1) / np.sqrt(len(diff))),
            "buckets": per.round(3).reset_index().to_dict("records")}
