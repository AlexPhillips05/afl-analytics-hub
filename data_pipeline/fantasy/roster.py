"""Who is projected for an upcoming fixture, with what status and position. Pure.

No team sheet yet: the club's expected players (`expected`: from its current list, the players most likely to play, at
their last on-field position; see fantasy_projection/expected.py), status "expected". Without them (no list for the
club): everyone who played for the club in any of its last RECENT_GAMES games this season (a club with no game yet this
season: its last RECENT_GAMES of the previous season), at their last named position. A team sheet (extended squad, Thursday): only the named players, at their named positions, "expected".
The final team (team_status FINAL_TEAM, Friday): named on-field = "selected", INT = "bench", EMERG = "emergency".
"""
import numpy as np
import pandas as pd

from fantasy.absences import named_weights
from fantasy.load import BENCH, EMERGENCY, UPCOMING_COLUMNS
from fixture.names import map_team

EXPECTED, SELECTED, BENCH_STATUS, EMERGENCY_STATUS = "expected", "selected", "bench", "emergency"
FINAL_TEAM = "FINAL_TEAM"
RECENT_GAMES = 3
FIXTURE_COLUMNS = ("fixture_id", "season", "round_number", "is_final", "date", "home_team", "away_team",
                   "home_win_prob")
LINEUP_COLUMNS = ("fixture_id", "team", "player_id", "position", "team_status")


def status_from_position(position, final: bool) -> str:
    if not final:
        return EXPECTED
    if position in EMERGENCY:
        return EMERGENCY_STATUS
    if position in BENCH:
        return BENCH_STATUS
    return SELECTED


def recent_players(played: pd.DataFrame, team: str, season: int, before: pd.Timestamp) -> list[str]:
    """Players in any of the team's last RECENT_GAMES played games of `season` before `before` (or of the previous
    season when it has none yet)."""
    mine = played[(played["team"] == team) & (played["date"] < before)]
    pool = mine[mine["season"] == season]
    if pool.empty:
        pool = mine[mine["season"] == season - 1]
    keys = pool.drop_duplicates("game_key").sort_values("date", kind="stable")["game_key"].tail(RECENT_GAMES)
    return sorted(pool.loc[pool["game_key"].isin(keys), "player_id"].unique())


def lineup_frame(raw: pd.DataFrame, known_fixture_ids: set[str], open_fixture_ids: set[str]) -> pd.DataFrame:
    """raw_afl_lineups rows -> LINEUP_COLUMNS (AFL Tables team names) for the fixtures still to start."""
    unknown = sorted(set(raw["provider_id"]) - set(known_fixture_ids))
    if unknown:
        raise ValueError(f"Lineups for fixtures not in the fixtures table: {unknown} (run load_fixture.py)")
    rows = raw[raw["provider_id"].isin(open_fixture_ids)]
    out = pd.DataFrame({"fixture_id": rows["provider_id"], "team": rows["team"].map(map_team),
                         "player_id": rows["player_id"], "position": rows["position"],
                         "team_status": rows["team_status"]})
    return out.drop_duplicates(["fixture_id", "player_id"], keep="last").reset_index(drop=True)


def build_roster(history: pd.DataFrame, fixtures: pd.DataFrame, lineups: pd.DataFrame,
                 expected: dict[str, list[tuple[str, str]]] | None = None) -> pd.DataFrame:
    """One row per projected player per fixture side: UPCOMING_COLUMNS + status + named_weight (how much he counts when
    the team's shares are added up, fantasy/absences.py; NaN, neutral, for recent players). `expected`: each club's
    (player_id, position) before its team sheet; a club missing from it falls back to its recent players."""
    played = history[history["played"].astype(bool)]
    last_position = played.sort_values("date", kind="stable").groupby("player_id")["position"].last().to_dict()
    sheets = {key: sheet for key, sheet in lineups.groupby(["fixture_id", "team"])} if len(lineups) else {}
    rows = []
    for fx in fixtures.itertuples(index=False):
        day = pd.Timestamp(fx.date)
        for team, opponent, is_home in ((fx.home_team, fx.away_team, True), (fx.away_team, fx.home_team, False)):
            p = fx.home_win_prob
            win = (p if is_home else 1 - p) if pd.notna(p) else np.nan
            base = dict(game_key=fx.fixture_id, season=int(fx.season), round_number=fx.round_number,
                        is_final=bool(fx.is_final), date=day, team=team, opponent=opponent, is_home=is_home,
                        team_win_prob=win)
            sheet = sheets.get((fx.fixture_id, team))
            if sheet is None and expected is not None and expected.get(team):
                for pid, position in expected[team]:
                    rows.append({**base, "player_id": pid, "position": position, "status": EXPECTED,
                                 "named_weight": 1.0})
            elif sheet is None:
                for pid in recent_players(played, team, int(fx.season), day):
                    rows.append({**base, "player_id": pid, "position": last_position.get(pid), "status": EXPECTED,
                                 "named_weight": np.nan})
            else:
                final = bool((sheet["team_status"] == FINAL_TEAM).all())
                sheet = sheet.assign(named_weight=named_weights(sheet["position"], final))
                for r in sheet.itertuples(index=False):
                    rows.append({**base, "player_id": r.player_id, "position": r.position,
                                 "status": status_from_position(r.position, final),
                                 "named_weight": r.named_weight})
    return pd.DataFrame(rows, columns=[*UPCOMING_COLUMNS, "status", "named_weight"])


def named_chances(roster: pd.DataFrame, lineups: pd.DataFrame) -> pd.DataFrame:
    """Chance of playing for the players on a team sheet: their weight in build_roster (1 a player, a share of the open
    places for an extended squad's interchange, 0 an emergency). Clubs without a sheet have no rows. Only a player's
    first game of a round counts (a club can have two)."""
    out = roster.rename(columns={"named_weight": "chance"})
    out = out[["season", "round_number", "team", "player_id", "chance", "game_key"]]
    sheets = lineups[["fixture_id", "team"]].drop_duplicates().rename(columns={"fixture_id": "game_key"})
    out = out.merge(sheets, on=["game_key", "team"]).drop(columns="game_key")
    return out.drop_duplicates(["season", "round_number", "player_id"]).reset_index(drop=True)


def sheet_games(roster: pd.DataFrame, lineups: pd.DataFrame, played: pd.DataFrame) -> pd.DataFrame:
    """Each club's team sheet as fantasy_projection/after_sheet.py reads it: its first game of the round with a sheet.
    Left out, so one club never costs the others theirs: finals, a game already in `played` (lineups fetched before
    it), and a sheet that is sure of nobody."""
    out = roster.rename(columns={"named_weight": "chance"})
    out = out.loc[~out["is_final"].astype(bool),
                  ["team", "player_id", "chance", "round_number", "game_key", "date"]]
    sheets = lineups[["fixture_id", "team"]].drop_duplicates().rename(columns={"fixture_id": "game_key"})
    out = out.merge(sheets, on=["game_key", "team"])
    last = out["team"].map(played.groupby("team")["date"].max())
    out = out[~(out["date"] <= last)].sort_values(["date", "game_key"], kind="stable")
    out = out[out["game_key"] == out.groupby("team")["game_key"].transform("first")]
    return out[out.groupby("team")["chance"].transform("max") >= 1].reset_index(drop=True)
