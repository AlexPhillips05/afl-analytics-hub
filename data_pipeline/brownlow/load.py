"""Build player_matches (one row per player per played match) from the raw AFL API player stats, the AFL Tables
Brownlow votes and the coaches votes. Pure: no database access. Raises ValueError listing every problem found."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta

import pandas as pd

from brownlow.names import (COACHES_CORRECTIONS, COACHES_GAME_CORRECTIONS, club_team, find_player, map_coaches_team,
                            strip_club_code)
from db.team_stats import canonical_team
from elo.models import MatchResult
from fixture.names import map_team

# raw_afl_player_stats stat columns, copied to player_matches unchanged. rating_points is fractional.
# centre_bounce_attendances, kick_ins, kick_ins_play_on (null before ~2021) and ruck_contests (real from 2012) are
# stored for the role data page but are not model features (features use explicit lists, never PLAYER_STATS).
PLAYER_STATS = (
    "kicks", "handballs", "disposals", "marks", "contested_marks", "tackles", "goals", "behinds", "goal_assists",
    "score_involvements", "clearances", "centre_clearances", "stoppage_clearances", "contested_possessions",
    "uncontested_possessions", "hitouts", "kick_ins", "kick_ins_play_on", "intercept_marks", "intercepts", "spoils",
    "metres_gained", "inside_50s", "centre_bounce_attendances", "ruck_contests", "frees_for", "frees_against",
    "rating_points", "fantasy_points",
)
PLAYER_COLUMNS = ("match_id", "team", "player_id", "given_name", "surname", "position", "captain", "time_on_ground")
COACHES_TOTAL = 30          # two coaches x (5 + 4 + 3 + 2 + 1)
BROWNLOW_VOTES = [1, 2, 3]  # the votes of one home-and-away game, sorted
ROUND_WINDOW_DAYS = 7      # a coaches game links to a match within this many days of its listed round

# Matches with a permanent upstream data hole, excluded from every check, with null votes (so never trained on):
# match id -> reason. Add one only after confirming the hole at the source.
KNOWN_GAPS: dict[str, str] = {}


@dataclass
class LoadResult:
    player_matches: pd.DataFrame   # PLAYER_COLUMNS + PLAYER_STATS + coaches_votes + brownlow_votes
    warnings: list[str]


def _problem_error(problems: list[str]) -> ValueError:
    shown = "\n  ".join(problems[:25])
    more = f"\n  ... and {len(problems) - 25} more" if len(problems) > 25 else ""
    return ValueError(f"{len(problems)} problems building player_matches:\n  {shown}{more}")


def link_games(api: pd.DataFrame, matches: list[MatchResult]) -> tuple[pd.DataFrame, list[str], list[str]]:
    """AFL API rows -> PLAYER_COLUMNS + PLAYER_STATS with the AFL Tables match id and team names.

    A game links to the match with the same season and pair of teams (either way round: the sources can disagree on
    the home team of a final, e.g. the 2015 Grand Final) within a day of its UTC start date. A game after the latest
    match isn't in AFL Tables yet: skipped with a warning. Returns (rows, problems, warnings).
    """
    a = api.copy()
    for col in ("home_team", "away_team", "team"):
        a[col] = a[col].map(map_team)
    a["date"] = pd.to_datetime(a["utc_start_time"], utc=True).dt.date
    by_teams: dict[tuple, list[MatchResult]] = defaultdict(list)
    for m in matches:
        by_teams[(m.season, frozenset((m.home_team, m.away_team)))].append(m)
    latest = max(m.date for m in matches)

    match_ids, problems, warnings = {}, [], []
    for g in a.drop_duplicates("provider_id").itertuples(index=False):
        pair = frozenset((g.home_team, g.away_team))
        hits = [m for m in by_teams[(g.season, pair)] if abs((m.date - g.date).days) <= 1]
        if len(hits) == 1:
            match_ids[g.provider_id] = hits[0].match_id
        elif not hits and g.date > latest:
            warnings.append(f"AFL API game {g.provider_id} ({g.home_team} v {g.away_team}, {g.date}) "
                            "is not in AFL Tables yet: skipped")
        else:
            problems.append(f"AFL API game {g.provider_id} ({g.home_team} v {g.away_team}, {g.date}) "
                            f"matches {len(hits)} AFL Tables matches")
    a["match_id"] = a["provider_id"].map(match_ids)
    a = a[a["match_id"].notna()]
    dupes = a[a.duplicated(["match_id", "player_id"])]
    problems += [f"Player {r.player_id} appears twice in {r.match_id}" for r in dupes.itertuples(index=False)]
    return a[[*PLAYER_COLUMNS, *PLAYER_STATS]].reset_index(drop=True), problems, warnings


def _groups(players: pd.DataFrame, keys) -> dict:
    """Group key -> that group's rows (original index kept)."""
    return {k: players.iloc[idx] for k, idx in players.groupby(keys, sort=False).indices.items()}


def attach_brownlow(players: pd.DataFrame, afltables: pd.DataFrame,
                    matches: list[MatchResult]) -> tuple[pd.DataFrame, list[str], set[int]]:
    """Add brownlow_votes: 0-3 in home-and-away games of counted seasons (AFL Tables has votes), else null.

    `afltables` has date, home_team, away_team, playing_for, first_name, surname, brownlow_votes. Returns
    (players, problems, counted seasons).
    """
    by_key = {(m.date, m.home_team, m.away_team): m for m in matches}
    t = afltables.copy()
    for col in ("home_team", "away_team", "playing_for"):
        t[col] = t[col].map(canonical_team)
    t["match"] = [by_key.get(k) for k in zip(t["date"], t["home_team"], t["away_team"])]
    problems = [f"AFL Tables votes for an unknown match: {r.date} {r.home_team} v {r.away_team}"
                for r in t[t["match"].isna()].drop_duplicates(["date", "home_team", "away_team"]).itertuples()]
    t = t[t["match"].notna()]
    t["season"] = [m.season for m in t["match"]]
    counted = set(t.loc[t["brownlow_votes"].fillna(0) > 0, "season"].unique().tolist())

    info = {m.match_id: m for m in matches}
    p = players.copy()
    eligible = [not info[mid].is_final and info[mid].season in counted and mid not in KNOWN_GAPS
                for mid in p["match_id"]]
    p["brownlow_votes"] = pd.array([0 if e else pd.NA for e in eligible], dtype="Int64")

    seasons = {info[mid].season for mid in p["match_id"].unique()}
    voted = t[(t["brownlow_votes"].fillna(0) > 0) & t["season"].isin(seasons)]
    groups = _groups(p, ["match_id", "team"])
    for r in voted.itertuples(index=False):
        mid = r.match.match_id
        if r.match.is_final or mid in KNOWN_GAPS:
            continue
        cands = groups.get((mid, r.playing_for))
        pid = None if cands is None else find_player(f"{r.first_name} {r.surname}", cands)
        if pid is None:
            problems.append(f"Brownlow: {r.first_name} {r.surname} ({r.playing_for}, {mid}) not found in AFL API stats")
            continue
        p.loc[cands.index[cands["player_id"] == pid], "brownlow_votes"] = int(r.brownlow_votes)

    present = set(p["match_id"])
    for m in matches:
        if m.is_final or m.season not in counted or m.season not in seasons or m.match_id in KNOWN_GAPS:
            continue
        if m.match_id not in present:
            problems.append(f"Brownlow: no AFL API stats for {m.match_id} ({m.date} {m.home_team} v {m.away_team})")
    polled = p[p["brownlow_votes"].fillna(0) > 0]
    sums = polled.groupby("match_id")["brownlow_votes"].apply(lambda v: sorted(int(x) for x in v))
    for mid in p.loc[pd.Series(eligible, index=p.index), "match_id"].unique():
        got = sums.get(mid, [])
        if list(got) != BROWNLOW_VOTES:
            problems.append(f"Brownlow: {mid} has votes {list(got)} linked, need {BROWNLOW_VOTES}")
    return p, problems, counted


def attach_coaches(players: pd.DataFrame, coaches: pd.DataFrame,
                   matches: list[MatchResult]) -> tuple[pd.DataFrame, list[str], list[str]]:
    """Add coaches_votes: 0-10 in home-and-away games whose coaches votes are in, else null.

    `coaches` has season, round_index (1 = the season's first home-and-away round), home_team, away_team,
    player_name ("Name (CLUB)") and coaches_votes. A game links to the season's match between the same two teams
    (either way round) played within ROUND_WINDOW_DAYS of the dates of the round the coaches list it in, nearest to
    that round's middle. This matters for postponed games: AFL Tables files the two 2025 Opening Round games delayed
    by Cyclone Alfred under round 0; the coaches list them in the rounds they were played. A round with any game that
    doesn't link is dropped with a warning (a stale or unpublished page). A player is looked up in the team their club
    code names; COACHES_CORRECTIONS and COACHES_GAME_CORRECTIONS fix confirmed mistakes at the source. Returns
    (players, problems, warnings).
    """
    home_and_away = [m for m in matches if not m.is_final]
    round_dates: dict[tuple[int, int], list] = defaultdict(list)
    by_pair: dict[tuple, list[MatchResult]] = defaultdict(list)
    for m in home_and_away:
        round_dates[(m.season, m.round_number)].append(m.date)
        by_pair[(m.season, frozenset((m.home_team, m.away_team)))].append(m)
    rounds: dict[int, list[int]] = defaultdict(list)
    for season, number in sorted(round_dates):
        rounds[season].append(number)

    c = coaches.copy()
    c["player_name"] = [COACHES_CORRECTIONS.get((r.season, r.round_index, r.player_name), r.player_name)
                        for r in c.itertuples(index=False)]
    teams = [COACHES_GAME_CORRECTIONS.get((r.season, r.round_index, r.home_team, r.away_team),
                                          (r.home_team, r.away_team)) for r in c.itertuples(index=False)]
    c["home_team"] = [map_coaches_team(h) for h, _ in teams]
    c["away_team"] = [map_coaches_team(a) for _, a in teams]
    window = timedelta(days=ROUND_WINDOW_DAYS)

    def match_id(r) -> str | None:
        nums = rounds.get(r.season, [])
        if not 1 <= r.round_index <= len(nums):
            return None
        dates = round_dates[(r.season, nums[r.round_index - 1])]
        first, last = min(dates), max(dates)
        middle = first + (last - first) / 2
        near = [m for m in by_pair[(r.season, frozenset((r.home_team, r.away_team)))]
                if first - window <= m.date <= last + window]
        return min(near, key=lambda m: abs(m.date - middle)).match_id if near else None

    c["match_id"] = [match_id(r) for r in c.itertuples(index=False)]
    warnings, problems = [], []
    latest_season = max(m.season for m in matches)

    def drop_round(season: int, round_index: int, why: str) -> None:
        nonlocal c
        text = f"Coaches votes {season} round {round_index}: {why}; round skipped"
        (problems if season < latest_season else warnings).append(text)
        c = c[~((c["season"] == season) & (c["round_index"] == round_index))]

    bad = c.groupby(["season", "round_index"])["match_id"].apply(lambda s: s.isna().any())
    for season, round_index in bad[bad].index:
        drop_round(season, round_index, "a game doesn't match that round")
    # The site serves the latest published round's page for an unpublished one: a round whose games all link to
    # matches an earlier round of the season already claimed is such a stale page.
    claimed: dict[int, set[str]] = defaultdict(set)
    for (season, round_index), g in sorted(c.groupby(["season", "round_index"]), key=lambda kv: kv[0]):
        ids = set(g["match_id"])
        if ids <= claimed[season]:
            drop_round(season, round_index, "all its games were already given by an earlier round (a stale page)")
        else:
            claimed[season] |= ids
    c = c[~c["match_id"].isin(KNOWN_GAPS)]
    games = c.drop_duplicates(["season", "round_index", "home_team", "away_team"])
    doubled = games.loc[games["match_id"].duplicated(), "match_id"]
    problems += [f"Coaches votes: two games link to {mid}" for mid in doubled]

    p = players.copy()
    coached = set(c["match_id"])
    p["coaches_votes"] = pd.array([0 if mid in coached else pd.NA for mid in p["match_id"]], dtype="Int64")
    totals = c.groupby("match_id")["coaches_votes"].sum()
    problems += [f"Coaches votes for {mid} total {total:g}, need {COACHES_TOTAL}"
                 for mid, total in totals.items() if total != COACHES_TOTAL]
    groups = _groups(p, ["match_id", "team"])
    present = set(p["match_id"])
    unlinked: set[str] = set()      # games with a vote-getter that didn't link: their total is already a problem
    for r in c.itertuples(index=False):
        if r.match_id not in present:
            problems.append(f"Coaches votes for {r.match_id}, which has no AFL API stats")
            unlinked.add(r.match_id)
            continue
        team = club_team(r.player_name)
        if team not in (r.home_team, r.away_team):
            problems.append(f"Coaches votes: {r.player_name} ({r.match_id}) has an unknown club code or another team's")
            unlinked.add(r.match_id)
            continue
        cands = groups.get((r.match_id, team))
        if cands is None:
            problems.append(f"Coaches votes: {r.player_name} ({r.match_id}): no AFL API players for {team}")
            unlinked.add(r.match_id)
            continue
        if r.coaches_votes != int(r.coaches_votes):
            problems.append(f"Coaches votes: {r.player_name} in {r.match_id} has {r.coaches_votes} (not whole)")
            unlinked.add(r.match_id)
            continue
        pid = find_player(strip_club_code(r.player_name), cands)
        if pid is None:
            problems.append(f"Coaches votes: {r.player_name} ({r.match_id}) not found in AFL API stats")
            unlinked.add(r.match_id)
            continue
        p.loc[cands.index[cands["player_id"] == pid], "coaches_votes"] = int(r.coaches_votes)
    # Two published names resolving to one player would overwrite a total silently: re-check on the player rows.
    reported = {mid for mid, total in totals.items() if total != COACHES_TOTAL} | unlinked
    linked = p[p["match_id"].isin(coached)].groupby("match_id")["coaches_votes"].sum()
    problems += [f"Coaches votes for {mid} total {total:g} after linking players, need {COACHES_TOTAL}"
                 for mid, total in linked.items() if total != COACHES_TOTAL and mid not in reported
                 and mid in present]
    return p, problems, warnings


def _missing_season_problems(players: pd.DataFrame, matches: list[MatchResult]) -> list[str]:
    """A season with home-and-away matches but no AFL API rows, from the first season the API covers on."""
    info = {m.match_id: m.season for m in matches}
    have = {info[mid] for mid in players["match_id"].unique()}
    if not have:
        return []
    return [f"No AFL API player stats for {season}: refetch with fetch_player_stats_afl.R"
            for season in sorted({m.season for m in matches if not m.is_final and m.season >= min(have)} - have)]


def build_player_matches(api: pd.DataFrame, afltables: pd.DataFrame, coaches: pd.DataFrame,
                         matches: list[MatchResult]) -> LoadResult:
    players, problems, warnings = link_games(api, matches)
    players, brownlow_problems, _ = attach_brownlow(players, afltables, matches)
    players, coaches_problems, coaches_warnings = attach_coaches(players, coaches, matches)
    problems += brownlow_problems + coaches_problems + _missing_season_problems(players, matches)
    if problems:
        raise _problem_error(problems)
    return LoadResult(players, warnings + coaches_warnings)
