import copy
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import pandas as pd

from elo.config import EloConfig
from elo.k_factor import k_factor
from elo.models import MatchResult
from elo.mov import mov_multiplier
from elo.scoring import adjusted_score, conversion_rate
from elo.vai import VenueAdjustment


@dataclass(frozen=True)
class SeasonStart:
    """How ratings start a season: rating = target + carryover x (rating - target). A club without a target gets
    the average (initial_rating)."""
    carryover: float
    targets: Mapping[str, float]


class EloEngine:
    def __init__(self, config: EloConfig | None = None, season_starts: Mapping[int, SeasonStart] | None = None):
        self.config = config or EloConfig()
        self.season_starts = dict(season_starts or {})   # seasons without an entry: config.carryover towards 1500
        self.ratings: dict[str, float] = {}
        self._current_season: int | None = None
        self._last_date = None
        # Goal/shot totals: completed seasons vs. the season in progress. The conversion
        # rate only ever uses completed seasons, so no match can see its own (or a later)
        # result. State persists across process_matches calls, so batching doesn't matter.
        self._prior_goals = 0
        self._prior_shots = 0
        self._season_goals = 0
        self._season_shots = 0
        self.vai = VenueAdjustment(self.config)

    def get_rating(self, team: str) -> float:
        return self.ratings.get(team, self.config.initial_rating)

    @property
    def league_avg_conversion(self) -> float:
        if self.config.league_avg_conversion is not None:
            return self.config.league_avg_conversion
        return conversion_rate(self._prior_goals, self._prior_shots, self.config.fallback_conversion)

    def _start_season(self, season: int) -> None:
        if self._current_season is None or season == self._current_season:
            return
        self._prior_goals += self._season_goals
        self._prior_shots += self._season_shots
        self._season_goals = 0
        self._season_shots = 0
        # Season carryover: keep `carryover` of each team's deviation from the mean,
        # regress the rest — applied before the new season's first pre-game rating is read.
        start = self.season_starts.get(season)
        carryover = start.carryover if start else self.config.carryover
        for team, rating in list(self.ratings.items()):
            mean = self.config.initial_rating
            if start:
                mean = start.targets.get(team, mean)
            self.ratings[team] = mean + carryover * (rating - mean)
        self.vai.start_new_season()

    def _pre_game(self, home_team: str, away_team: str, venue: str | None) -> tuple[float, ...]:
        """Ratings, VAI, effective difference and expected home win probability before a match."""
        home_rating = self.get_rating(home_team)
        away_rating = self.get_rating(away_team)
        # Venue Adjustment Index: unknown venue => no home advantage (and no tweak update).
        if venue is None:
            home_vai = away_vai = 0.0
        else:
            home_vai = self.vai.value(home_team, venue, is_home=True)
            away_vai = self.vai.value(away_team, venue, is_home=False)
        elo_diff = (home_rating + home_vai) - (away_rating + away_vai)
        expected_home = 1 / (1 + 10 ** (-elo_diff / 400))
        return home_rating, away_rating, home_vai, away_vai, elo_diff, expected_home

    def _engine_for(self, season: int) -> "EloEngine":
        """This engine, or for a later season a copy with that season's carryover applied. An earlier season raises."""
        if self._current_season is not None and season < self._current_season:
            raise ValueError(f"Can't predict season {season}: the engine has already processed {self._current_season}")
        if self._current_season is not None and season > self._current_season:
            engine = copy.deepcopy(self)  # carry over on a copy so this engine's state is untouched
            engine._start_season(season)
            return engine
        return self

    def predict(self, home_team: str, away_team: str, venue: str | None, season: int) -> dict[str, float]:
        """Pre-game values for an unplayed match, exactly as process_matches would compute them. Changes no state.

        A later season than the last match processed gets the season carryover (ratings and VAI tweaks) that
        process_matches would apply at that season's first match. An earlier season raises.
        """
        engine = self._engine_for(season)
        home_rating, away_rating, home_vai, away_vai, _, expected_home = engine._pre_game(home_team, away_team, venue)
        return {"home_rating": home_rating, "away_rating": away_rating, "home_vai": home_vai, "away_vai": away_vai,
                "expected_home_win_prob": expected_home}

    def predict_gaps(self, games: Sequence[tuple[str, str, str]], season: int) -> list[float]:
        """Elo gap (rating + VAI, home minus away) of each (home, away, venue), as `predict` sees it. Changes no state;
        one season carryover for the lot, so it is quick for every pair of clubs."""
        engine = self._engine_for(season)
        return [engine._pre_game(*game)[4] for game in games]

    def ratings_for_season(self, season: int) -> dict[str, float]:
        """Each rated team's rating for its next game in `season`: carried over if that season hasn't started, the
        current rating if it's the season in progress. Changes no state; an earlier season raises."""
        return dict(self._engine_for(season).ratings)

    def process_matches(self, matches: Sequence[MatchResult]) -> pd.DataFrame:
        rows = []
        for match in matches:
            # The engine trusts input order (it never sorts) but refuses input that
            # visibly goes backwards — processing out of order would leak future results.
            if self._current_season is not None and match.season < self._current_season:
                raise ValueError(f"Match out of order: season {match.season} after {self._current_season}")
            if match.date is not None:
                if self._last_date is not None and match.date < self._last_date:
                    raise ValueError(f"Match out of order: {match.date} after {self._last_date}")
                self._last_date = match.date
            self._start_season(match.season)
            self._current_season = match.season

            home_rating, away_rating, home_vai, away_vai, elo_diff, expected_home = self._pre_game(
                match.home_team, match.away_team, match.venue)

            # Phase 2: who played. The expected result (and the MoV dampening input) use the lineup-adjusted gap,
            # so a side missing its best players is expected to do worse and loses less rating when it does.
            lineup_shift = self.config.lineup_beta * match.lineup_diff
            if lineup_shift:
                elo_diff += lineup_shift
                expected_home = 1 / (1 + 10 ** (-elo_diff / 400))

            conversion = self.league_avg_conversion
            adj_home = adjusted_score(
                match.home_scoring_shots, match.home_score, conversion,
                self.config.scoring_shot_weight, self.config.actual_score_weight,
            )
            adj_away = adjusted_score(
                match.away_scoring_shots, match.away_score, conversion,
                self.config.scoring_shot_weight, self.config.actual_score_weight,
            )
            adjusted_margin = adj_home - adj_away

            # Outcome is judged on adjusted margin (not the scoreboard) and is continuous:
            # a logistic of the margin rather than a hard 1/0.5/0, so near-identical close
            # games produce near-identical updates. The scoreboard's influence is set by
            # actual_score_weight inside the adjusted margin, not by a separate W/L rule.
            actual_home = 1 / (1 + math.exp(-adjusted_margin / self.config.outcome_scale))

            multiplier = mov_multiplier(adjusted_margin, elo_diff, self.config)
            k = k_factor(match.round_number, match.is_final, self.config)
            rating_change = k * multiplier * (actual_home - expected_home)

            new_home_rating = home_rating + rating_change
            new_away_rating = away_rating - rating_change
            self.ratings[match.home_team] = new_home_rating
            self.ratings[match.away_team] = new_away_rating
            if match.venue is not None:
                self.vai.update(match.home_team, match.away_team, match.venue, rating_change)

            # Counted only after this match is rated, and only feeds the conversion rate
            # once the season is complete.
            self._season_goals += match.home_goals + match.away_goals
            self._season_shots += match.home_scoring_shots + match.away_scoring_shots

            rows.append({
                "match_id": match.match_id,
                "season": match.season,
                "round_number": match.round_number,
                "is_final": match.is_final,
                "home_team": match.home_team,
                "away_team": match.away_team,
                "home_rating_pre": home_rating,
                "away_rating_pre": away_rating,
                "home_vai": home_vai,
                "away_vai": away_vai,
                "home_rating_post": new_home_rating,
                "away_rating_post": new_away_rating,
                "expected_home_win_prob": expected_home,
                "league_avg_conversion": conversion,
                "adjusted_margin": adjusted_margin,
                "actual_home_outcome": actual_home,
                "rating_change": rating_change,
                "lineup_shift": lineup_shift,
            })

        return pd.DataFrame(rows)
