"""Settings for the Brownlow projection, produced by data_pipeline/replay_brownlow.py --fit.

Provenance (replay_brownlow.py --fit, 2026-12-12):
- Vote estimates for 2014-2021 built walk-forward (each season from a model fitted on 2012..season-1, with the holdout
  model's features, penalty and temperature T = 0.990).
- The projection replayed after every round of 2015, 2017-2019 and 2021 (2016 and 2020 excluded from parameter
  optimisation, as everywhere in this project; they still serve as priors) at 2,000 simulations per grid point.
  Chosen by top-3 log loss over every projected player and round. 2022-2026 untouched.
- First grid (half-life 3/5/8/12 x shrink 1/3/6) chose its corner, 12 / 6 (0.015667). Extended grid
  (8/12/20/32 x 6/12/24) chose 12 / 6 again, now inside: half-life is nearly flat from 8 to 32 (0.01567-0.01576 at
  shrink 6); shrink 6 beats 3 (0.01585) and 12 (0.01619).
- Reading: form moves slowly (a game's weight halves over 12 games), and last season counts for 6 games' worth early on.
- No-history form: the median end-of-season form (centred log p3) of players who didn't play the season before,
  over the fit seasons, at half-life 12.
"""
from brownlow_projection.season import Settings

HALF_LIFE = 12.0
SHRINK = 6.0
NO_HISTORY = -1.8097

# One random strength offset per player per simulated season, shared by all his games (log p3 units): umpires rate
# some players above or below the model all year. Added after replay look 1 failed the gate (overconfident).
# replay_brownlow.py --fit-sigma (2026-12-12, same fit seasons, half-life 12 / shrink 6 held): sigma 0 / 0.25 / 0.5 /
# 0.75 / 1.0 / 1.5 -> top-3 log loss 0.01567 / 0.01474 / 0.01353 / 0.01323 / 0.01344 / 0.01463; winner log loss
# 1.624 / 1.454 / 1.274 / 1.268 / 1.383 / 1.717. Both best at 0.75.
SIGMA = 0.75

SETTINGS = Settings(HALF_LIFE, SHRINK, NO_HISTORY, SIGMA)
