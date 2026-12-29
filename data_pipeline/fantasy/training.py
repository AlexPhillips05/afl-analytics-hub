"""Fantasy training pieces: folds, out-of-fold predictions, component fitting and the model choice. Pure."""
from dataclasses import replace

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.metrics import mean_poisson_deviance

from fantasy.absences import ruckman_rows
from fantasy.artifact import FantasyModel, RuckModels
from fantasy.direct import fit_direct
from fantasy.features import FeatureSettings, build_features
from fantasy.rates import fit_rate
from fantasy.scoring import STATS, WEIGHTS
from fantasy.simulate import fit_sim_params
from fantasy.tog import fit_tog, residual_keys, with_residuals

FIRST_SEASON = 2012
DEV_LAST = 2021
HOLDOUT_FIRST, HOLDOUT_LAST = 2022, 2026
# Walk-forward validation seasons; 2020 (16-minute quarters) stays in training only.
VALIDATION_SEASONS = (2015, 2016, 2017, 2018, 2019, 2021)
SETTINGS_GRID = tuple(FeatureSettings(short_half_life=s, long_half_life=l) for s in (2.0, 4.0) for l in (8.0, 16.0))


def trainable(features: pd.DataFrame) -> pd.Series:
    """Played games with a real TOG (the rows models train and are scored on)."""
    return features["played"].astype(bool) & features["exposure"].notna()


JOBS = 6                   # processes fitting at once; joblib shares the cores' threads between them


def _fit_predict(component: str, kind: str, features: pd.DataFrame, train, val, parts) -> pd.Series:
    """One out-of-fold prediction: component is "tog", "direct" or a stat."""
    tr, va = features.loc[train], features.loc[val]
    if component == "tog":
        out = fit_tog(kind, tr, parts=parts).predict(va)
    elif component == "direct":
        out = fit_direct(kind, tr, parts).predict(va)
    else:
        out = fit_rate(component, kind, tr, parts).predict_rate(va)
    return pd.Series(out, index=val)


def oof_components(components: dict[str, str], features: pd.DataFrame, folds, parts=()) -> dict[str, pd.Series]:
    """{component: its out-of-fold predictions} for {component: model kind}, fitted JOBS at a time. The same numbers as
    fitting them one by one."""
    numeric = features.select_dtypes(["number", "bool"])     # what the models read; text columns are slow to send
    jobs = [(c, k, tr, va) for c, k in components.items() for _, tr, va in folds]
    done = Parallel(n_jobs=JOBS)(delayed(_fit_predict)(c, k, numeric, tr, va, tuple(parts)) for c, k, tr, va in jobs)
    n = len(folds)
    return {c: pd.concat(done[i * n:(i + 1) * n]) for i, c in enumerate(components)}


def make_folds(features: pd.DataFrame, val_seasons=VALIDATION_SEASONS) -> list[tuple[int, pd.Index, pd.Index]]:
    ok = trainable(features)
    return [(s, features.index[ok & (features["season"] < s)], features.index[ok & (features["season"] == s)])
            for s in val_seasons]


def oof_tog(kind: str, features: pd.DataFrame, folds, parts=()) -> pd.Series:
    return oof_components({"tog": kind}, features, folds, parts)["tog"]


def oof_rate(stat: str, kind: str, features: pd.DataFrame, folds, parts=()) -> pd.Series:
    return oof_components({stat: kind}, features, folds, parts)[stat]


def oof_direct(kind: str, features: pd.DataFrame, folds, parts=()) -> pd.Series:
    return oof_components({"direct": kind}, features, folds, parts)["direct"]


def debut_mean(rows: pd.DataFrame) -> float:
    debut = rows.loc[rows["games_played"] == 0, "fantasy_points"]
    return float(debut.mean()) if len(debut) else float(rows["fantasy_points"].mean())


def baseline(features: pd.DataFrame, index: pd.Index, mean: float) -> pd.Series:
    """The EWMA baseline (fp_base); a player with no earlier game gets `mean`."""
    return features.loc[index, "fp_base"].fillna(mean)


def oof_baseline(features: pd.DataFrame, folds) -> pd.Series:
    return pd.concat([baseline(features, va, debut_mean(features.loc[tr])) for _, tr, va in folds])


def expected_score(rates: dict[str, pd.Series], tog: pd.Series, features: pd.DataFrame) -> pd.Series:
    exposure = tog * features.loc[tog.index, "quarter_factor"]
    return sum(WEIGHTS[s] * rates[s].loc[tog.index] * exposure for s in STATS)


def oof_expected_scores(model, features: pd.DataFrame, parts=None, val_seasons=VALIDATION_SEASONS) -> pd.Series:
    """Walk-forward out-of-fold expected scores with a per-stat model's TOG and rate kinds, and its parts (or
    `parts`); ruckmen from its ruck set's parts if it has one."""
    parts = model.settings.parts if parts is None else parts
    kinds = {"tog": model.tog.kind, **{s: model.rates[s].kind for s in STATS}}
    folds = make_folds(features, val_seasons)

    def scores(with_parts):
        out = oof_components(kinds, features, folds, with_parts)
        return expected_score({s: out[s] for s in STATS}, out["tog"], features)

    expected = scores(parts)
    if model.ruck is None:
        return expected
    return expected.mask(ruckman_rows(features.loc[expected.index]), scores(model.ruck.tog.parts))


def rate_deviance(stat: str, rate: pd.Series, features: pd.DataFrame) -> float:
    """Mean Poisson deviance of a stat's predicted counts at the actual exposure."""
    mu = np.clip(rate * features.loc[rate.index, "exposure"], 1e-9, None)
    return float(mean_poisson_deviance(features.loc[rate.index, stat], mu))


def mae(pred: pd.Series, features: pd.DataFrame) -> float:
    return float(np.mean(np.abs(pred - features.loc[pred.index, "fantasy_points"])))


def select_settings(games: pd.DataFrame, grid=SETTINGS_GRID,
                    val_seasons=VALIDATION_SEASONS) -> tuple[FeatureSettings, pd.DataFrame, list[dict]]:
    """Feature settings with the lowest CV MAE of the per-stat model (ridge TOG, GLM rates):
    (settings, their features, table of every grid point)."""
    best, table = None, []
    for settings in grid:
        features = build_features(games, settings)
        folds = make_folds(features, val_seasons)
        out = oof_components({"tog": "ridge", **{s: "glm" for s in STATS}}, features, folds, settings.parts)
        cv_mae = mae(expected_score({s: out[s] for s in STATS}, out["tog"], features), features)
        table.append({"short_half_life": settings.short_half_life, "long_half_life": settings.long_half_life,
                      "cv_mae": cv_mae})
        if best is None or cv_mae < best[2]:
            best = (settings, features, cv_mae)
    return best[0], best[1], table


# Seasons (the last ones of a training range) whose out-of-fold predictions fit the range spread and TOG pools.
OOF_SEASONS = 6


def oof_sim_inputs(features: pd.DataFrame, index: pd.Index, tog_kind: str, rate_kinds: dict[str, str],
                   n_seasons: int = OOF_SEASONS, parts=()):
    """Walk-forward over the last n_seasons of features.loc[index]: (counts, mu, lines, TOG residuals, residual
    keys) where mu and the TOG predictions come from models fitted on earlier seasons only."""
    rows = features.loc[index]
    seasons = sorted(rows["season"].unique())[-n_seasons:]
    folds = [(s, rows.index[rows["season"] < s], rows.index[rows["season"] == s]) for s in seasons]
    folds = [f for f in folds if len(f[1]) and len(f[2])]
    if not folds:
        raise ValueError("No season has earlier training seasons for out-of-fold inputs")
    out = oof_components({"tog": tog_kind, **{s: rate_kinds[s] for s in STATS}}, rows, folds, parts)
    val = rows.loc[out["tog"].index]
    rates = np.column_stack([out[s] for s in STATS])
    return (val[list(STATS)].to_numpy(float), rates * val["exposure"].to_numpy(float)[:, None],
            val["line"].to_numpy(), val["time_on_ground"].to_numpy(float) - out["tog"].to_numpy(),
            residual_keys(val).to_numpy())


def fit_components(features: pd.DataFrame, index: pd.Index, tog_kind: str, rate_kinds: dict[str, str],
                   direct_kind: str, oof: bool = True, parts=()):
    """(TogModel, {stat: RateModel}, DirectModel, SimParams, debut mean) fitted on features.loc[index]. With oof (the
    default) the range spread and TOG residual pools come from out-of-fold predictions (oof_sim_inputs)."""
    train = features.loc[index]
    tog = fit_tog(tog_kind, train, parts=parts)
    rates = {s: fit_rate(s, rate_kinds[s], train, parts) for s in STATS}
    direct = fit_direct(direct_kind, train, parts)
    if oof:
        counts, mu, lines, resid, keys = oof_sim_inputs(features, index, tog_kind, rate_kinds, parts=parts)
        tog = with_residuals(tog, resid, keys)
    else:
        counts = train[list(STATS)].to_numpy(float)
        mu = (np.column_stack([rates[s].predict_rate(train) for s in STATS])
              * train["exposure"].to_numpy(float)[:, None])
        lines = train["line"].to_numpy()
    sim = fit_sim_params(counts, mu, lines)
    return tog, rates, direct, sim, debut_mean(train)


def fit_ruck(features: pd.DataFrame, index: pd.Index, tog_kind: str, rate_kinds: dict[str, str], parts) -> RuckModels:
    """The ruckmen's set (fantasy/artifact.py): the same kinds with the ruck part added, fitted on every player in
    features.loc[index]. The ranges still come from the main set."""
    train, parts = features.loc[index], ("ruck", *parts)
    return RuckModels(fit_tog(tog_kind, train, parts=parts),
                      {s: fit_rate(s, rate_kinds[s], train, parts) for s in STATS})


def fit_before(model: FantasyModel, features: pd.DataFrame, season: int) -> FantasyModel:
    """A per-stat model of the same kinds and parts, fitted only on seasons before `season`: what would have projected
    it. For the season projection's averages: no ruckmen's set (it never uses one) and `model`'s own spread settings."""
    train = features[trainable(features) & (features["season"] < season)]
    parts = model.settings.parts
    return replace(model, mode="per_stat", tog=fit_tog(model.tog.kind, train, parts=parts),
                   rates={s: fit_rate(s, model.rates[s].kind, train, parts) for s in STATS}, direct=None, ruck=None,
                   debut_mean=debut_mean(train), trained_seasons=(int(train["season"].min()), season - 1),
                   version=f"walk-forward-{season}")


def choose(cv_mae: dict, cv_pass: dict, holdout_mae: dict) -> str:
    """'per_stat' or 'direct' when it passed the CV gate and beat the baseline on holdout MAE (lower CV MAE wins if
    both did); otherwise 'baseline'."""
    passing = [c for c in ("per_stat", "direct") if cv_pass[c] and holdout_mae[c] < holdout_mae["baseline"]]
    return min(passing, key=lambda c: cv_mae[c]) if passing else "baseline"
