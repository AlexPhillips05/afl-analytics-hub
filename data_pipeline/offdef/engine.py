import math
from collections.abc import Mapping, Sequence

import pandas as pd

from elo.models import MatchResult
from elo.scoring import conversion_rate, expected_points_per_shot
from elo.venues import team_state, venue_state
from offdef.config import OffDefConfig

Stats = Mapping[str, tuple[float | None, float | None]]   # match_id -> (home inside 50s, away inside 50s)


class OffDefEngine:
    """Per-team attack and defence ratings in points, updated from each side's observed score vs expectation.

    Input must be chronological (raises on an earlier season or date). Pure: no database access.
    """

    def __init__(self, config: OffDefConfig | None = None):
        self.config = config or OffDefConfig()
        self.att: dict[str, float] = {}
        self.dfn: dict[str, float] = {}
        self.league_avg = self.config.initial_league_avg
        self._alpha = 1 - 0.5 ** (2 / self.config.league_half_life)   # one game = two team-games
        self._current_season: int | None = None
        self._last_date = None
        # [goals, shots, points with i50 data, i50]: completed seasons vs the season in progress
        self._prior = [0.0, 0.0, 0.0, 0.0]
        self._season = [0.0, 0.0, 0.0, 0.0]

    def _start_season(self, season: int) -> None:
        if self._current_season is None or season == self._current_season:
            return
        self._prior = [p + s for p, s in zip(self._prior, self._season)]
        self._season = [0.0, 0.0, 0.0, 0.0]
        c = self.config.carryover
        self.att = {t: c * v for t, v in self.att.items()}
        self.dfn = {t: c * v for t, v in self.dfn.items()}

    def _home_pts(self, home: str, away: str, venue: str | None) -> float:
        pts = self.config.label_pts
        if venue is not None:
            state = venue_state(venue)
            pts += self.config.state_pts * ((team_state(home) == state) - (team_state(away) == state))
        return pts

    def _k(self, round_number: int, is_final: bool) -> float:
        c = self.config
        if is_final:
            return c.finals_k
        return c.k_late + (c.k_early - c.k_late) * math.exp(-round_number / c.tau)

    def _observed(self, shots: int, score: int, i50: float | None, pps: float, ppi: float) -> float:
        c = self.config
        if c.w_i50 > 0 and i50 is not None:
            return c.w_shots * shots * pps + c.w_i50 * i50 * ppi + (1 - c.w_shots - c.w_i50) * score
        return c.w_shots * shots * pps + (1 - c.w_shots) * score

    def process_matches(self, matches: Sequence[MatchResult], stats: Stats | None = None) -> pd.DataFrame:
        c = self.config
        if c.w_i50 > 0 and stats is None:
            raise ValueError("Variant B (w_i50 > 0) needs inside 50s: run load_team_stats.py and pass stats")
        rows = []
        for m in matches:
            if self._current_season is not None and m.season < self._current_season:
                raise ValueError(f"Match out of order: season {m.season} after {self._current_season}")
            if m.date is not None:
                if self._last_date is not None and m.date < self._last_date:
                    raise ValueError(f"Match out of order: {m.date} after {self._last_date}")
                self._last_date = m.date
            self._start_season(m.season)
            self._current_season = m.season

            h, a = m.home_team, m.away_team
            ha, hd, aa, ad = self.att.get(h, 0.0), self.dfn.get(h, 0.0), self.att.get(a, 0.0), self.dfn.get(a, 0.0)
            home_pts = self._home_pts(h, a, m.venue)
            avg = self.league_avg
            exp_home = avg + ha - ad + home_pts / 2
            exp_away = avg + aa - hd - home_pts / 2

            pps = expected_points_per_shot(conversion_rate(int(self._prior[0]), int(self._prior[1]),
                                                           c.fallback_conversion))
            ppi = self._prior[2] / self._prior[3] if self._prior[3] > 0 else c.fallback_pts_per_i50
            hi, ai = (stats or {}).get(m.match_id, (None, None))
            have_i50 = hi is not None and ai is not None and not (math.isnan(hi) or math.isnan(ai))
            used_fallback = c.w_i50 > 0 and not have_i50
            obs_home = self._observed(m.home_scoring_shots, m.home_score, hi if have_i50 else None, pps, ppi)
            obs_away = self._observed(m.away_scoring_shots, m.away_score, ai if have_i50 else None, pps, ppi)

            k = self._k(m.round_number, m.is_final)
            err_home, err_away = obs_home - exp_home, obs_away - exp_away
            self.att[h] = ha + k * err_home
            self.dfn[a] = ad - k * err_home
            self.att[a] = aa + k * err_away
            self.dfn[h] = hd - k * err_away
            self.league_avg = avg + self._alpha * ((m.home_score + m.away_score) / 2 - avg)

            self._season[0] += m.home_goals + m.away_goals
            self._season[1] += m.home_scoring_shots + m.away_scoring_shots
            if have_i50:
                self._season[2] += m.home_score + m.away_score
                self._season[3] += hi + ai

            rows.append({
                "match_id": m.match_id, "season": m.season, "round_number": m.round_number, "is_final": m.is_final,
                "home_team": h, "away_team": a, "home_att": ha, "home_def": hd, "away_att": aa, "away_def": ad,
                "league_avg": avg, "home_pts": home_pts, "exp_home": exp_home, "exp_away": exp_away,
                "od_margin": exp_home - exp_away, "obs_home": obs_home, "obs_away": obs_away,
                "home_score": m.home_score, "away_score": m.away_score, "used_fallback": used_fallback,
            })
        return pd.DataFrame(rows)
