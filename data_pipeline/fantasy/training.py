"""Fantasy training pieces: folds, out-of-fold predictions, component fitting and the model choice. Pure."""
import numpy as np
import pandas as pd
from sklearn.metrics import mean_poisson_deviance

from fantasy.direct import fit_direct
from fantasy.features import FeatureSettings, build_features
from fantasy.rates import fit_rate
from fantasy.scoring import STATS, WEIGHTS
from fantasy.simulate import fit_sim_params
from fantasy.tog import fit_tog

FIRST_SEASON = 2012
DEV_LAST = 2021
HOLDOUT_FIRST, HOLDOUT_LAST = 2022, 2026
# Walk-forward validation seasons; 2020 (16-minute quarters) stays in training only.
VALIDATION_SEASONS = (2015, 2016, 2017, 2018, 2019, 2021)
SETTINGS_GRID = tuple(FeatureSettings(short_half_life=s, long_half_life=l) for s in (2.0, 4.0) for l in (8.0, 16.0))


def trainable(features: pd.DataFrame) -> pd.Series:
    """Played games with a real TOG (the rows models train and are scored on)."""
    return features["played"].astype(bool) & features["exposure"].notna()


def make_folds(features: pd.DataFrame, val_seasons=VALIDATION_SEASONS) -> list[tuple[int, pd.Index, pd.Index]]:
    ok = trainable(features)
    return [(s, features.index[ok & (features["season"] < s)], features.index[ok & (features["season"] == s)])
            for s in val_seasons]


def oof_tog(kind: str, features: pd.DataFrame, folds) -> pd.Series:
    return pd.concat([pd.Series(fit_tog(kind, features.loc[tr]).predict(features.loc[va]), index=va)
                      for _, tr, va in folds])


def oof_rate(stat: str, kind: str, features: pd.DataFrame, folds) -> pd.Series:
    return pd.concat([pd.Series(fit_rate(stat, kind, features.loc[tr]).predict_rate(features.loc[va]), index=va)
                      for _, tr, va in folds])


def oof_direct(kind: str, features: pd.DataFrame, folds) -> pd.Series:
    return pd.concat([pd.Series(fit_direct(kind, features.loc[tr]).predict(features.loc[va]), index=va)
                      for _, tr, va in folds])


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
        tog = oof_tog("ridge", features, folds)
        rates = {s: oof_rate(s, "glm", features, folds) for s in STATS}
        cv_mae = mae(expected_score(rates, tog, features), features)
        table.append({"short_half_life": settings.short_half_life, "long_half_life": settings.long_half_life,
                      "cv_mae": cv_mae})
        if best is None or cv_mae < best[2]:
            best = (settings, features, cv_mae)
    return best[0], best[1], table


def fit_components(features: pd.DataFrame, index: pd.Index, tog_kind: str, rate_kinds: dict[str, str],
                   direct_kind: str):
    """(TogModel, {stat: RateModel}, DirectModel, SimParams, debut mean) fitted on features.loc[index]."""
    train = features.loc[index]
    tog = fit_tog(tog_kind, train)
    rates = {s: fit_rate(s, rate_kinds[s], train) for s in STATS}
    direct = fit_direct(direct_kind, train)
    mu = (np.column_stack([rates[s].predict_rate(train) for s in STATS])
          * train["exposure"].to_numpy(float)[:, None])
    sim = fit_sim_params(train[list(STATS)].to_numpy(float), mu, train["line"].to_numpy())
    return tog, rates, direct, sim, debut_mean(train)


def choose(cv_mae: dict, cv_pass: dict, holdout_mae: dict) -> str:
    """'per_stat' or 'direct' when it passed the CV gate and beat the baseline on holdout MAE (lower CV MAE wins if
    both did); otherwise 'baseline'."""
    passing = [c for c in ("per_stat", "direct") if cv_pass[c] and holdout_mae[c] < holdout_mae["baseline"]]
    return min(passing, key=lambda c: cv_mae[c]) if passing else "baseline"
