from dataclasses import dataclass


@dataclass(frozen=True)
class OffDefConfig:
    """Attack/defence ratings (points). Tier-0 values are reasoned starting points, tuned by offdef/tuning.py.

    exp_home = league_avg + att_home - def_away + home_pts / 2;  exp_away = league_avg + att_away - def_home - home_pts / 2
    observed = w_shots * shots * pts_per_shot + w_i50 * i50 * pts_per_i50 + (1 - w_shots - w_i50) * score
    att += k * error (own side), def -= k * error (opponent's), k decays like Elo's K.
    """

    k_early: float = 0.30          # K at round 0: share of a side's scoring error moved into each rating
    k_late: float = 0.10           # settled K
    tau: float = 4.0               # decay (rounds)
    finals_k: float = 0.10         # fixed K in finals
    carryover: float = 0.70        # share of each rating kept between seasons (toward 0)
    w_shots: float = 0.65          # weight of scoring shots x points per shot in the observed score
    w_i50: float = 0.0             # weight of inside 50s x points per inside 50 (0 = variant A)
    league_half_life: float = 400.0  # team-games, for the league scoring average
    label_pts: float = 3.0         # listed home team, points of margin
    state_pts: float = 8.0         # playing in your home state, points of margin
    initial_league_avg: float = 90.0
    fallback_conversion: float = 0.50   # until one season is complete
    fallback_pts_per_i50: float = 1.6   # until one season with inside 50s is complete
    # ((season, factor), ...): that season's scores, shots and inside 50s count x factor (2020's short quarters). Off.
    season_scale: tuple[tuple[int, float], ...] = ()
