"""Synthetic player-game frames for the fantasy tests."""
import numpy as np
import pandas as pd

from fantasy.load import GAME_COLUMNS
from fantasy.scoring import STATS, fantasy_score

POSITIONS = ["RK", "C", "FF", "CHB", "INT"]


def synthetic_games(seasons=(2024, 2025), n_rounds=6, seed=0) -> pd.DataFrame:
    """Teams A and B (five players each: RK, C, FF, CHB, INT) play each other every week; stats are Poisson around
    fixed rates per TOG point. Player ids A0..A4, B0..B4; game keys "{season}-m{round}"."""
    rng = np.random.default_rng(seed)
    rows = []
    for season in seasons:
        for r in range(1, n_rounds + 1):
            day = pd.Timestamp(season, 3, 1) + pd.Timedelta(days=7 * r)
            for team, opp, home in (("A", "B", True), ("B", "A", False)):
                for i, pos in enumerate(POSITIONS):
                    tog = 40.0 if pos == "INT" else float(rng.integers(70, 95))
                    row = dict(game_key=f"{season}-m{r}", season=season, round_number=r, is_final=False, date=day,
                               team=team, opponent=opp, is_home=home, player_id=f"{team}{i}", position=pos,
                               team_win_prob=0.6 if home else 0.4, played=True, time_on_ground=tog)
                    for s in STATS:
                        row[s] = float(rng.poisson(0.05 * tog))
                    row["hitouts"] = float(rng.poisson(0.4 * tog)) if pos == "RK" else 0.0
                    row["kick_ins"] = float(rng.poisson(2)) if pos == "CHB" else 0.0
                    row["centre_bounce_attendances"] = float(rng.poisson(15)) if pos in ("RK", "C") else 0.0
                    row["clearances"] = {"RK": 2.0, "C": 6.0}.get(pos, 0.0)
                    rows.append(row)
    frame = pd.DataFrame(rows)
    frame["fantasy_points"] = fantasy_score(frame)
    return frame[list(GAME_COLUMNS)]
