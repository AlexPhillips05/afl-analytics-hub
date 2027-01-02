"""AFL Analytics Hub API: serves predictions already computed by data_pipeline/ (predict_round.py, seed_backtest.py).

Run (backend venv active, from backend/):  uvicorn app.main:app --reload
"""
from datetime import date, datetime, timezone
from itertools import groupby

import psycopg2
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse

from app import queries
from app.brownlow import PlayerGame, sheet_cells
from app.byes import TOP as BYE_TOP, ByeGame, build_byes
from app.chances import build_chances
from app.classic import AHEAD as CLASSIC_AHEAD, ClassicRow, build_classic, is_old, prices_fit
from app.classic_squad import (RECENT, RULES as SQUAD_RULES, RoundGames, build_past, build_squad, rounds_gone,
                               rounds_left, season_averages, trades_for)
from app.db import get_conn
from app.dvp import MIN_TOG, DvpRow, build_dvp, match_ups, prepare
from app.fantasy import (BENCH_LIMITS, POSITIONS, DEFAULT_BENCH, DEFAULT_LEAGUE_SIZE, DEFAULT_STARTERS, LEAGUE_SIZES,
                         STARTER_LIMITS, BASES, ADP_PLATFORMS, points_per_game, points_per_round, vorp)
from app.queries import FANTASY_ESTIMATE_STATS
from app.highlights import highlights
from app.market import market_order
from app.metrics import match_bits, summarise, tip_correct
from app.out_of_position import FIRST_SEASON as POSITION_FIRST_SEASON, RoleRow, check_update, find as find_out_of_position
from app.ratings import RatingRow, build_history
from app.schemas import (Accuracy, BrownlowBoard, BrownlowGame, BrownlowGamePlayer, BrownlowGames, BrownlowHistory,
                         BrownlowPlayer, BrownlowPoint, BrownlowRace, BrownlowSeason, BrownlowSheet,
                         BrownlowSheetPlayer, Disagreed, Game, Health, Ladder, LadderChances, LadderProjection, LadderRun, LadderTeam, MarketTip, Metrics,
                         ClassicSquadBoard,
                         RatingHistory, Ratings, Result, RoundAccuracy, RoundInfo, RoundTips, SeasonInfo, Source,
                         TeamRating, FantasyBoard, FantasyPlayerDetail, FantasyRound, FantasySeason, TrendBoard, TrendSeason,
                         RoleBoard, RoleSeason, DvpBoard, OutOfPositionBoard, OutOfPositionSeason,
                         PositionUpdates, WithWithoutBoard, WithWithoutPlayers, ByeBoard, ClassicBoard)
from app.role_reasons import Games, explain, swap
from app.roles import FIRST_SEASON as ROLE_FIRST_SEASON, STATS as ROLE_STATS, RoleGame, build_board
from app.security import api_key_middleware
from app.trends import (ABSENT_GAMES, DEFAULT_MEASURE, DEFAULT_WINDOW, DIRECTIONS, VIEW_MEASURES, VIEWS, WINDOWS, TrendRecord, gap,
                        matches, rank_records, values)
from app.with_without import (DEFAULT_BACK, LOOK_BACKS, VIEWS as WITH_WITHOUT_VIEWS, Appearance, ClubGames, ClubRow, compare,
                              first_season, list_players)

app = FastAPI(title="AFL Analytics Hub API", version="0.1.0")
# Only the website's server calls the API (browsers never do), so no CORS; every path but /health needs X-API-Key.
app.middleware("http")(api_key_middleware)


@app.exception_handler(psycopg2.OperationalError)
def database_unavailable(_request: Request, _exc: psycopg2.OperationalError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": "Database unavailable"})


@app.get("/health", response_model=Health)
def health(conn=Depends(get_conn)):
    with conn.cursor() as cur:
        cur.execute("SELECT 1")
    return {"status": "ok", "database": "ok"}


@app.get("/api/seasons", response_model=list[SeasonInfo])
def seasons(conn=Depends(get_conn)):
    return [{"season": s, "sources": sources} for s, sources in queries.seasons(conn)]


@app.get("/api/rounds", response_model=list[RoundInfo])
def rounds(season: int | None = None, source: Source = "live", conn=Depends(get_conn)):
    """A season's rounds that have predictions, in order. Default season: the latest with predictions."""
    if season is None:
        season = queries.latest_season(conn, source)
    if season is None:
        return []
    return [{"round_number": r, "round_name": name} for r, name in queries.rounds(conn, source, season)]


def _market(row: dict) -> MarketTip | None:
    p, margin = row["market_home_win_prob"], row["market_pred_home_margin"]
    if p is None:
        return None
    h, a = row["home_score"], row["away_score"]
    played = h is not None
    return MarketTip(
        tip=row["home_team"] if p >= 0.5 else row["away_team"], home_win_prob=p, pred_home_margin=margin,
        tip_correct=tip_correct(p, h, a) if played else None,
        margin_error=abs(margin - (h - a)) if played and margin is not None else None,
        bits=match_bits(p, h, a) if played else None,
    )


def _game(row: dict, marks: list[str]) -> Game:
    row = {**row, "lineup_notes": row["lineup_notes"] or []}
    result = None
    if row["home_score"] is not None:
        h, a = row["home_score"], row["away_score"]
        p = row["home_win_prob"]
        result = Result(home_score=h, away_score=a, home_margin=h - a, tip_correct=tip_correct(p, h, a),
                        margin_error=abs(row["pred_home_margin"] - (h - a)), bits=match_bits(p, h, a))
    weather = (dict(kind=row["weather_kind"], rain_mm=row["weather_rain_mm"], wind_kmh=row["weather_wind_kmh"])
               if row["weather_kind"] else None)
    return Game(**{k: row[k] for k in Game.model_fields if k not in ("result", "market", "highlights", "weather")},
                result=result, market=_market(row), highlights=marks, weather=weather)


@app.get("/api/tips", response_model=RoundTips)
def tips(season: int | None = None, round: int | None = None, source: Source = "live", conn=Depends(get_conn)):
    """One round's tips. Default: the earliest round with an unplayed game (else the latest round)."""
    if round is None:
        found = queries.current_round(conn, source, season)
        if found is None:
            raise HTTPException(404, f"No {source} predictions" + (f" for {season}" if season else ""))
        season, round = found
    elif season is None:
        season = queries.latest_season(conn, source)
    games = queries.round_games(conn, source, season, round) if season is not None else []
    if not games:
        raise HTTPException(404, f"No {source} predictions for {season} round {round}")
    before = _final_places(queries.ladder_rows(conn, season, before_round=round))
    rounds_played = sum(1 for r in queries.ladder_rounds_played(conn, season) if 1 <= r < round)
    marks = highlights(games, before, rounds_played)
    return RoundTips(season=season, round_number=round, round_name=games[0]["round_name"], source=source,
                     games=[_game(g, marks[g["fixture_id"]]) for g in games])


def _metrics(games: list[dict]) -> dict:
    return summarise([(g["home_win_prob"], g["pred_home_margin"], g["home_score"], g["away_score"]) for g in games])


def _market_metrics(games: list[dict]) -> Metrics | None:
    """The market's record on the games it tipped among `games` (the same scored games as ours); None if none."""
    tipped = [g for g in games if g["market_home_win_prob"] is not None]
    if not tipped:
        return None
    return Metrics(**summarise([(g["market_home_win_prob"], g["market_pred_home_margin"], g["home_score"],
                                 g["away_score"]) for g in tipped]))


def _disagreed(games: list[dict]) -> Disagreed | None:
    """Who was right on the games where our tip and the market's differ; None without market tips."""
    tipped = [g for g in games if g["market_home_win_prob"] is not None]
    if not tipped:
        return None
    apart = [g for g in tipped if (g["home_win_prob"] >= 0.5) != (g["market_home_win_prob"] >= 0.5)]
    decided = [g for g in apart if g["home_score"] != g["away_score"]]
    ours = sum(tip_correct(g["home_win_prob"], g["home_score"], g["away_score"]) for g in decided)
    return Disagreed(games=len(apart), ours=ours, market=len(decided) - ours, draws=len(apart) - len(decided))


@app.get("/api/accuracy", response_model=Accuracy)
def accuracy(season: int | None = None, source: Source = "live", conn=Depends(get_conn)):
    """Season accuracy over locked tips for played games. Default season: the latest with predictions."""
    if season is None:
        season = queries.latest_season(conn, source)
        if season is None:
            raise HTTPException(404, f"No {source} predictions")
    games = queries.scored_games(conn, source, season)
    rounds = [
        RoundAccuracy(round_number=r, round_name=group[0]["round_name"], market=_market_metrics(group),
                      disagreed=_disagreed(group), **_metrics(group))
        for r, group in ((r, list(g)) for r, g in groupby(games, key=lambda g: g["round_number"]))
    ]
    return Accuracy(season=season, source=source, rounds=rounds, market=_market_metrics(games),
                    disagreed=_disagreed(games), **_metrics(games))


@app.get("/api/ratings", response_model=Ratings)
def ratings(conn=Depends(get_conn)):
    rows = queries.ratings(conn)
    return Ratings(
        as_of=rows[0][2] if rows else None, config_name=rows[0][3] if rows else None,
        ratings=[TeamRating(rank=i, team=team, rating=rating) for i, (team, rating, _, _) in enumerate(rows, start=1)],
    )


@app.get("/api/ratings/seasons", response_model=list[int])
def rating_seasons(conn=Depends(get_conn)):
    seasons = queries.rating_seasons(conn)
    pre = queries.preseason_ratings(conn)
    return [pre[0], *seasons] if pre else seasons


@app.get("/api/ratings/history", response_model=RatingHistory)
def rating_history(season: int | None = None, conn=Depends(get_conn)):
    """Each club's rating after every game of a season, by round slot. Default: the latest season with ratings."""
    pre = queries.preseason_ratings(conn)
    if season is None:
        seasons = queries.rating_seasons(conn)
        season = seasons[0] if seasons else None
    if pre is not None and season == pre[0]:
        return RatingHistory(
            season=season, as_of=None, points_per_elo=queries.points_per_elo(conn),
            slots=[{"key": "start", "label": "Start"}],
            teams=[{"team": t, "rating": r, "points": [{"slot": "start", "rating": r, "change": 0.0, "bye": False,
                                                        "game": None}]} for t, r in pre[1]])
    rows = [RatingRow(*r) for r in queries.rating_rows(conn, season)] if season is not None else []
    if not rows:
        raise HTTPException(404, f"No ratings for {season}")
    slots, teams = build_history(rows)
    return RatingHistory(season=season, as_of=max(r.date for r in rows), points_per_elo=queries.points_per_elo(conn),
                         slots=slots, teams=teams)


def _percentage(points_for: int, points_against: int) -> float:
    if points_against == 0:
        return 0.0 if points_for == 0 else float("inf")
    return points_for / points_against * 100


@app.get("/api/ladder/seasons", response_model=list[int])
def ladder_seasons(conn=Depends(get_conn)):
    return queries.ladder_seasons(conn)


def _ladder_key(t: dict):
    return (-t["points"], -t["percentage"], -t["points_for"], t["team"])


def _rank_changes(conn, season: int, through: date | None, teams: list[dict]) -> dict[str, int]:
    """Places each club has moved since the previous round (positive = up): the ladder as shown against the ladder
    without the latest round's results. Empty until two rounds have results (before that everyone was level)."""
    rounds = queries.ladder_rounds_played(conn, season, through)
    if len(rounds) < 2:
        return {}
    before = _final_places(queries.ladder_rows(conn, season, through=through, before_round=rounds[-1]))
    return {t["team"]: before[t["team"]] - i for i, t in enumerate(teams, start=1) if t["team"] in before}


def _final_places(rows) -> dict[str, int]:
    teams = [dict(team=n, points=4 * w + 2 * d, percentage=_percentage(pf, pa), points_for=pf)
             for n, _p, w, _l, d, pf, pa in rows]
    return {t["team"]: i for i, t in enumerate(sorted(teams, key=_ladder_key), start=1)}


@app.get("/api/ladder/rounds", response_model=list[int])
def ladder_rounds(season: int, conn=Depends(get_conn)):
    return queries.ladder_projection_rounds(conn, season)[1]


@app.get("/api/ladder/chances/seasons", response_model=list[int])
def ladder_chances_seasons(conn=Depends(get_conn)):
    return queries.chances_seasons(conn)


@app.get("/api/ladder/chances", response_model=LadderChances)
def ladder_chances(season: int | None = None, conn=Depends(get_conn)):
    """Each club's chances of every finals stage at every stored point of a season. Default: the latest season."""
    if season is None:
        seasons = queries.chances_seasons(conn)
        season = seasons[0] if seasons else None
    rows = queries.chances_rows(conn, season) if season is not None else []
    if not rows:
        raise HTTPException(404, f"No finals chances for {season}")
    return build_chances(rows, season, queries.ladder_final_round(conn, season))


@app.get("/api/ladder", response_model=Ladder)
def ladder(season: int | None = None, round: int | None = None, conn=Depends(get_conn)):
    """Actual standings for any season with results or fixtures, plus the stored projection when there is one.

    Order: points, percentage, points for, club name (the same rules as data_pipeline/ladder/standings.py). Before
    a game is played every club is level, so clubs are ordered by projected points then projected percentage.

    `round` replays the stored projection made after that round (-1 pre-season, 0 Opening Round, 1-24; 404 if none):
    standings count only results up to that projection's date, and when the season is complete each club's actual
    final home-and-away place is returned as `finished`. Without `round`, the live projection (if any) is shown.
    """
    if season is None:
        seasons = queries.ladder_seasons(conn)
        season = seasons[0] if seasons else None
    source, rounds = (None, []) if season is None else queries.ladder_projection_rounds(conn, season)
    if round is not None and round not in rounds:
        raise HTTPException(404, f"No ladder projection for {season} after round {round}")
    if season is not None:
        as_of, latest_round, unplayed = queries.ladder_meta(conn, season)
    else:
        as_of, latest_round, unplayed = None, None, 0
    in_progress = as_of is None or unplayed > 0
    chosen = round if round is not None else (rounds[-1] if source == "live" and rounds and in_progress else None)
    proj_rows = queries.ladder_projection_rows(conn, season, chosen, source) if chosen is not None else []
    projected = {r[0]: r for r in proj_rows}
    premier = queries.premier_chances(conn, season, chosen, source) if projected else {}
    complete = as_of is not None and unplayed == 0
    finished: dict[str, int] = {}
    cut = None
    if season is None:
        rows = []
    elif round is not None:
        cut = proj_rows[0][10] if proj_rows else None
        rows = queries.ladder_rows(conn, season, through=cut or date.min)
        if complete:
            finished = _final_places(queries.ladder_rows(conn, season))
        as_of, latest_round = cut, None
    else:
        rows = queries.ladder_rows(conn, season)
    if not rows:
        raise HTTPException(404, f"No ladder for {season}")
    ratings = (queries.ladder_ratings_as_of(conn, season, cut) if round is not None
               else queries.ladder_ratings(conn, season))

    teams = []
    for name, played, wins, losses, draws, pf, pa in rows:
        p = projected.get(name)
        teams.append(dict(
            team=name, played=played, wins=wins, losses=losses, draws=draws, points_for=pf, points_against=pa,
            percentage=min(_percentage(pf, pa), 9999.0),   # JSON can't carry infinity (unbeaten, nothing conceded)
            points=4 * wins + 2 * draws,
            rating=ratings.get(name),
            projection=LadderProjection(expected_wins=p[3], expected_points=p[4], expected_percentage=p[5],
                                        finals=p[6], top4=p[7], first=p[8], positions=p[9],
                                        premier=premier.get(name)) if p else None,
            finished=finished.get(name),
        ))
    if as_of is None and projected:
        teams.sort(key=lambda t: (-t["projection"].expected_points if t["projection"] else 0,
                                  -t["projection"].expected_percentage if t["projection"] else 0, t["team"]))
    else:
        teams.sort(key=_ladder_key)

    moved = _rank_changes(conn, season, cut or date.min if round is not None else None, teams) if as_of else {}
    any_run = next(iter(projected.values()), None)
    return Ladder(
        season=season, finals_spots=10 if season >= 2026 else 8, as_of=as_of, latest_round=latest_round,
        status="pre-season" if as_of is None else "in-progress" if (unplayed or round is not None) else "final",
        projection_run=LadderRun(simulations=any_run[1], generated_at=any_run[2]) if any_run else None,
        points_per_elo=queries.points_per_elo(conn),
        after_round=chosen, source=source if chosen is not None else None,
        final_round=queries.ladder_final_round(conn, season) if complete else None,
        teams=[LadderTeam(rank=i, rank_change=moved.get(t["team"]), **t) for i, t in enumerate(teams, start=1)],
    )


def _brownlow_season(conn, season: int) -> tuple[str, list[int]]:
    for s, source, rounds in queries.brownlow_seasons(conn):
        if s == season and rounds:
            return source, rounds
    raise HTTPException(404, f"No Brownlow projection for {season}")


@app.get("/api/brownlow/seasons", response_model=list[BrownlowSeason])
def brownlow_seasons(conn=Depends(get_conn)):
    return [{"season": s, "source": source, "rounds": rounds} for s, source, rounds in queries.brownlow_seasons(conn)]


@app.get("/api/brownlow", response_model=BrownlowBoard)
def brownlow(season: int, round: int | None = None, conn=Depends(get_conn)):
    """The projected count as it stood after a round (default: the latest stored round). Live rows where the season
    has them, otherwise backtest rows."""
    source, rounds = _brownlow_season(conn, season)
    round_ = rounds[-1] if round is None else round
    rows = queries.brownlow_board(conn, season, source, round_)
    if not rows:
        raise HTTPException(404, f"No Brownlow projection for {season} round {round_}")
    players = [BrownlowPlayer(player_id=r[0], name=r[1], team=r[2], votes_so_far=r[3], expected_total=r[4],
                              low=r[5], high=r[6], p_win=r[7], p_top3=r[8], ineligible=r[9], actual_votes=r[12])
               for r in rows]
    return BrownlowBoard(season=season, round=round_, source=source, simulations=rows[0][10],
                         generated_at=rows[0][11], players=players)


@app.get("/api/brownlow/history", response_model=BrownlowHistory)
def brownlow_history(season: int, conn=Depends(get_conn)):
    """Each round's expected total and win chance for every player who was ever in a round's top 10."""
    source, _ = _brownlow_season(conn, season)
    players = []
    for pid, group in groupby(queries.brownlow_history(conn, season, source), key=lambda r: r[0]):
        rows = list(group)    # ordered by round, so the last row's club is his latest (a player can change club)
        players.append(BrownlowRace(player_id=pid, name=rows[0][1], team=rows[-1][2],
                                    points=[BrownlowPoint(round=r[3], expected_total=r[4], p_win=r[5])
                                            for r in rows]))
    return BrownlowHistory(season=season, source=source, players=players)


@app.get("/api/brownlow/sheet", response_model=BrownlowSheet)
def brownlow_sheet(season: int, round: int | None = None, limit: int = Query(20, ge=1), conn=Depends(get_conn)):
    """The count sheet after a round (default: the latest stored round): the top `limit` players by expected total,
    each with a cell per home-and-away round and his win chance at each stored round so far."""
    source, stored = _brownlow_season(conn, season)
    round_ = stored[-1] if round is None else round
    rows = queries.brownlow_board(conn, season, source, round_)[:limit]
    if not rows:
        raise HTTPException(404, f"No Brownlow projection for {season} round {round_}")
    counted = queries.brownlow_counted(conn, season)
    winners = queries.brownlow_winners(conn, season) if counted else []
    ids = [r[0] for r in rows]

    club_games: dict[str, dict[int, int]] = {}
    for team, r, n in queries.brownlow_club_games(conn, season):
        club_games.setdefault(team, {})[r] = n
    rounds = sorted({r for games in club_games.values() for r in games})
    player_games: dict[str, dict[int, list[PlayerGame]]] = {}
    for pid, r, fixture_id, expected, votes in queries.brownlow_player_games(conn, season, source, ids):
        player_games.setdefault(pid, {}).setdefault(r, []).append(PlayerGame(fixture_id, expected, votes))
    trend: dict[str, list[dict]] = {}
    for pid, r, p_win in queries.brownlow_win_trend(conn, season, source, round_, ids):
        trend.setdefault(pid, []).append({"round": r, "p_win": p_win})

    players = [BrownlowSheetPlayer(
        player_id=r[0], name=r[1], team=r[2], votes_so_far=r[3], expected_total=r[4], low=r[5], high=r[6], p_win=r[7],
        p_top3=r[8], ineligible=r[9], actual_votes=r[12], win_trend=trend.get(r[0], []),
        cells=sheet_cells(rounds, round_, club_games.get(r[2], {}), player_games.get(r[0], {}), r[3], r[4], counted))
        for r in rows]
    return BrownlowSheet(season=season, round=round_, source=source, simulations=rows[0][10],
                         generated_at=rows[0][11], counted=counted, winners=winners, rounds=rounds,
                         players=players)


@app.get("/api/brownlow/games", response_model=BrownlowGames)
def brownlow_games(season: int, round: int, per_game: int = Query(5, ge=1), player: str | None = None,
                   conn=Depends(get_conn)):
    """A round's home-and-away games by start time, each with its top `per_game` players by expected votes (plus, once counted, any other who polled; live
    estimates where the season has them, else backtest). Games not yet estimated have no players. `player` (the sheet
    cell's player) is listed in his game even outside the top, flagged `outside_top`."""
    source = queries.brownlow_estimate_source(conn, season)
    games = queries.brownlow_games(conn, season, round, source)
    if not games:
        raise HTTPException(404, f"No games for {season} round {round}")
    counted = queries.brownlow_counted(conn, season)
    by_game: dict[str, list[BrownlowGamePlayer]] = {}
    for fid, pid, name, team, p3, p2, p1, expected, votes, outside in queries.brownlow_game_players(
            conn, season, round, source, per_game, counted, player):
        by_game.setdefault(fid, []).append(BrownlowGamePlayer(
            player_id=pid, name=name, team=team, p3=p3, p2=p2, p1=p1, expected_votes=expected,
            actual_votes=(votes or 0) if counted else None, outside_top=outside))
    return BrownlowGames(season=season, round=round, source=source, counted=counted, games=[
        BrownlowGame(fixture_id=fid, start_time=start, home_team=home, away_team=away, home_score=hs, away_score=aws,
                     home_win_prob=prob, players=by_game.get(fid, []))
        for fid, start, home, away, hs, aws, prob in games])


FANTASY_SORTS = ("avg", "total", "vorp")


def _fantasy_season(conn, season: int) -> tuple[str, list[int]]:
    for s, source, rounds in queries.fantasy_seasons(conn):
        if s == season:
            return source, list(rounds)
    raise HTTPException(status_code=404, detail=f"No fantasy projections for {season}")


@app.get("/api/fantasy/seasons", response_model=list[FantasySeason])
def fantasy_seasons(conn=Depends(get_conn)):
    return [{"season": s, "source": src, "rounds": list(r)} for s, src, r in queries.fantasy_seasons(conn)]


@app.get("/api/fantasy/players", response_model=FantasyBoard)
def fantasy_players(season: int, round: int | None = None, sort: str = "avg",
                    league_size: int = DEFAULT_LEAGUE_SIZE,
                    def_: int = Query(DEFAULT_STARTERS["DEF"], alias="def", ge=STARTER_LIMITS["DEF"][0],
                                      le=STARTER_LIMITS["DEF"][1]),
                    mid: int = Query(DEFAULT_STARTERS["MID"], ge=STARTER_LIMITS["MID"][0], le=STARTER_LIMITS["MID"][1]),
                    ruc: int = Query(DEFAULT_STARTERS["RUC"], ge=STARTER_LIMITS["RUC"][0], le=STARTER_LIMITS["RUC"][1]),
                    fwd: int = Query(DEFAULT_STARTERS["FWD"], ge=STARTER_LIMITS["FWD"][0], le=STARTER_LIMITS["FWD"][1]),
                    flex: int = Query(DEFAULT_STARTERS["FLEX"], ge=STARTER_LIMITS["FLEX"][0], le=STARTER_LIMITS["FLEX"][1]),
                    bench: int = Query(DEFAULT_BENCH, ge=BENCH_LIMITS[0], le=BENCH_LIMITS[1]),
                    position: str | None = None, basis: str = "round", conn=Depends(get_conn)):
    if league_size not in LEAGUE_SIZES:
        raise HTTPException(status_code=422, detail=f"league_size must be one of {list(LEAGUE_SIZES)}")
    if basis not in BASES:
        raise HTTPException(status_code=422, detail=f"basis must be one of {list(BASES)}")
    if sort not in FANTASY_SORTS:
        raise HTTPException(status_code=422, detail=f"sort must be one of {list(FANTASY_SORTS)}")
    if position is not None:
        position = position.upper()
        if position not in POSITIONS:
            raise HTTPException(status_code=422, detail=f"position must be one of {list(POSITIONS)}")
    source, rounds = _fantasy_season(conn, season)
    round_ = rounds[-1] if round is None else round
    if round_ not in rounds:
        raise HTTPException(status_code=404, detail=f"No {season} projection after round {round_}")
    rows = queries.fantasy_board(conn, season, source, round_)
    injuries = queries.fantasy_injuries(conn, season, source == "live", round_)
    adp = queries.fantasy_adp(conn, season)
    starters = {"DEF": def_, "MID": mid, "RUC": ruc, "FWD": fwd, "FLEX": flex}
    players = []
    for r in rows:
        (pid, name, team, positions, fallback, games, avg, exp_games, rest_avg, season_avg, total, ap10, ap90,
         tp10, tp90, chance, remaining, af_avg, af_status, last_avg, last_games, p_avg_100) = r
        players.append({"player_id": pid, "name": name, "team": team, "positions": list(positions),
                        "position_fallback": fallback, "games_so_far": games, "avg_so_far": avg,
                        "expected_games_remaining": exp_games, "expected_rest_avg": rest_avg,
                        "expected_season_avg": season_avg, "expected_season_total": total,
                        "season_avg_p10": ap10, "season_avg_p90": ap90, "season_total_p10": tp10,
                        "season_total_p90": tp90, "chance_next": chance, "af_proj_avg": af_avg,
                        "af_status": af_status, "last_season_avg": last_avg, "last_season_games": last_games,
                        "p_avg_100": p_avg_100,
                        "injury": _injury(injuries.get(pid)),
                        "adp": {k: adp.get(pid, {}).get(k) for k in ADP_PLATFORMS},
                        "ppr": points_per_round(rest_avg, exp_games, remaining, season_avg) if basis == "round"
                        else points_per_game(rest_avg, remaining, season_avg)})
    values = vorp([(p["player_id"], p["ppr"], p["positions"]) for p in players], league_size, starters, bench)
    for p in players:
        p["vorp"], p["vorp_position"] = values[p["player_id"]]
    remaining = rows[0][16] if rows else 0          # rounds left: the same on every row
    market = market_order({p["player_id"]: p["expected_rest_avg"] if remaining else p["expected_season_avg"]
                           for p in players}, queries.fantasy_market_ranks(conn, season))
    for p in players:
        p["market_rank"] = market[p["player_id"]]
    key = {"avg": lambda p: -(p["expected_season_avg"] or 0.0), "total": lambda p: -p["expected_season_total"],
           "vorp": lambda p: -p["vorp"]}[sort]
    players.sort(key=key)
    if position:
        players = [p for p in players if position in p["positions"]]
    for rank, p in enumerate(players, start=1):
        p["rank"] = rank
    return {"season": season, "round": round_, "source": source, "remaining_rounds": remaining,
            "settings": {"league_size": league_size, "def": def_, "mid": mid, "ruc": ruc, "fwd": fwd,
                         "flex": flex, "bench": bench, "sort": sort, "basis": basis}, "players": players}


def _injured(conn, season: int, round_: int, rounds: list[int]) -> set[str]:
    """Players on the injury list in force after `round_`: today's list for the latest round, else that week's."""
    return set(queries.fantasy_injuries(conn, season, round_ == max(rounds), round_))


def _injury(row) -> dict | None:
    if row is None:
        return None
    injury, estimated_return, updated_date, kind = row
    return {"injury": injury, "estimated_return": estimated_return, "updated_date": updated_date, "kind": kind}


def _estimate(row, with_player: bool) -> dict:
    stats_at = 10 if with_player else 7
    base = dict(zip(("fixture_id", "player_id", "name", "status", "position", "expected_tog", "expected_score", "p10",
                     "p50", "p90"), row[:10])) if with_player else dict(zip(
        ("fixture_id", "status", "expected_tog", "expected_score", "p10", "p50", "p90"), row[:7]))
    end = stats_at + len(FANTASY_ESTIMATE_STATS)
    base["stats"] = dict(zip(FANTASY_ESTIMATE_STATS, row[stats_at:end]))
    extra = row[end:]
    if with_player:
        base["team"], base["wet_expected_score"], last, opponent, venue, this_season, last_season = extra
        base["form"] = {"last": last or [], "opponent": opponent or [], "venue": venue or [],
                        "this_season": this_season, "last_season": last_season}
    else:
        start, base["opponent"], base["home"], *played = extra
        if played:                                   # a backtest game: its round and what he scored
            base["round"], base["actual_score"] = played
        base["start_time"] = start.astimezone(timezone.utc)
    return base


@app.get("/api/fantasy/player", response_model=FantasyPlayerDetail)
def fantasy_player(season: int, player_id: str, round: int | None = Query(None, ge=-1),
                   conn=Depends(get_conn)):
    """`round`: the after-round the page looks from. A backtest season's next game is his first game after it (its
    stored backtest estimate, with what he scored); a live season's is his next fixture still to be played."""
    source, _ = _fantasy_season(conn, season)
    rounds = [{"round": r, "bye": fixture is None, "fixture_id": fixture, "opponent": opp, "chance_of_playing": ch,
               "expected_score": exp, "score_sd": sd, "home": home}
              for r, fixture, opp, ch, exp, sd, home in queries.fantasy_player_rounds(conn, season, player_id)]
    history = [dict(zip(("after_round", "expected_season_avg", "season_avg_p10", "season_avg_p90",
                         "expected_games_remaining"), h))
               for h in queries.fantasy_player_history(conn, season, source, player_id)]
    if not history:
        raise HTTPException(status_code=404, detail=f"No {season} projection for {player_id}")
    games = [dict(zip(("round", "date", "fantasy_points", "time_on_ground", "opponent", "home"), g))
             for g in queries.fantasy_player_games(conn, season, player_id)]
    if source == "backtest":
        nxt = None if round is None else queries.fantasy_backtest_estimate(conn, season, player_id, round)
    else:
        nxt = queries.fantasy_next_estimate(conn, season, player_id)
    injury = queries.fantasy_injuries(conn, season, source == "live", round).get(player_id)
    return {"season": season, "player_id": player_id, "rounds": rounds, "history": history, "games": games,
            "next_game": _estimate(nxt, with_player=False) if nxt else None, "injury": _injury(injury)}


@app.get("/api/fantasy/classic", response_model=ClassicBoard)
def fantasy_classic(conn=Depends(get_conn)):
    """AFL Fantasy Classic's prices for the latest season beside our projections."""
    seasons = queries.fantasy_seasons(conn)          # newest first
    season, source, rounds = seasons[0] if seasons else (None, None, [])
    state = queries.classic_state(conn, season) if source == "live" else None
    if state is None:
        raise HTTPException(status_code=404, detail="No AFL Fantasy Classic prices yet")
    price_round, fetched = state
    after = rounds[-1]
    rows = [ClassicRow(*r) for r in queries.classic_players(conn, season, price_round, after)]
    projected = {}
    if prices_fit(price_round, after):
        projected = queries.classic_projected(conn, season, after, [max(after, 0) + n for n in CLASSIC_AHEAD])
    else:                                            # worked out from another round's prices
        rows = [r._replace(priced_at=None, breakeven=None) for r in rows]
    return {"season": season, "round": after, "price_round": price_round, "as_at": fetched,
            "old": is_old(fetched, price_round, after, queries.remaining_rounds(conn, season, after),
                          datetime.now(timezone.utc)),
            **build_classic(rows, projected, after)}


@app.get("/api/fantasy/classic/squad", response_model=ClassicSquadBoard)
def fantasy_classic_squad(conn=Depends(get_conn)):
    """What the Classic squad solver needs for the latest season."""
    seasons = queries.fantasy_seasons(conn)          # newest first
    season, source, rounds = seasons[0] if seasons else (None, None, [])
    state = queries.classic_state(conn, season) if source == "live" else None
    if state is None or season not in SQUAD_RULES:
        raise HTTPException(status_code=404, detail="No AFL Fantasy Classic squad figures yet")
    price_round, fetched = state
    after, now = rounds[-1], datetime.now(timezone.utc)
    rows = [ClassicRow(*r) for r in queries.classic_players(conn, season, price_round, after)]
    games = [RoundGames(*g) for g in queries.squad_round_games(conn, season)]
    left = rounds_left(games, after, now)
    gone = rounds_gone(games, left)
    prices, magic = {}, {}
    if prices_fit(price_round, after):
        prices, magic = queries.squad_prices(conn, season, after), queries.squad_magic(conn, season, after)
    else:                                            # worked out from another round's prices
        rows = [r._replace(priced_at=None, breakeven=None) for r in rows]
    named, sheets = queries.squad_named(conn, season, after, left[0].round) if left else ({}, set())
    board = build_squad(rows, left, queries.squad_projected(conn, season, after), named,
                        queries.squad_recent(conn, season, RECENT), prices, magic, sheets)
    byes = board.pop("bye_rounds")
    rules = {k: v for k, v in SQUAD_RULES[season].items() if k != "trades"}
    numbers = [g.round for g in gone]
    past, figures = build_past(gone, [p["player_id"] for p in board["players"]],
                               queries.squad_past_projected(conn, season, numbers),
                               queries.squad_past_scores(conn, season, numbers),
                               queries.squad_past_prices(conn, season, [*numbers, *(n + 1 for n in numbers)]),
                               queries.squad_past_ground(conn, season, numbers))
    avg_season, averages = season_averages(queries.squad_averages(conn, season), season)
    for p in board["players"]:
        p["past"], p["season_avg"] = figures[p["player_id"]], averages.get(p["player_id"])
    return {"season": season, "round": after, "past": past, "avg_season": avg_season,
            "next_start": left[0].first_bounce if left else None, "as_at": fetched,
            "rules": {**rules, "bye_rounds": byes},
            "trades": trades_for([g.round for g in left], SQUAD_RULES[season]["trades"]),
            "old": is_old(fetched, price_round, after, queries.remaining_rounds(conn, season, after), now), **board}


@app.get("/api/fantasy/round", response_model=FantasyRound)
def fantasy_round(season: int, round: int, conn=Depends(get_conn)):
    rows = queries.fantasy_round_estimates(conn, season, round)
    fixtures = [dict(zip(("fixture_id", "start_time", "home", "away", "venue", "home_win_prob", "pred_home_margin",
                          "home_score", "away_score"),
                         (r[0], r[1].astimezone(timezone.utc), *r[2:9])),
                     weather=dict(kind=r[9], rain_mm=r[10], wind_kmh=r[11]) if r[9] else None)
                for r in queries.fantasy_round_fixtures(conn, season, round)]
    games = [_estimate(r, with_player=True) for r in rows]
    dvp_season, dvp_rounds, dvp = _round_dvp(conn, season, round, fixtures, games)
    for g in games:
        g["dvp"] = dvp.get(g["player_id"])
    return {"season": season, "round": round, "fixtures": fixtures, "games": games, "dvp_season": dvp_season,
            "dvp_rounds": dvp_rounds}


def _round_dvp(conn, season: int, round_: int, fixtures: list[dict],
               games: list[dict]) -> tuple[int | None, int | None, dict[str, dict]]:
    """(the season the figures are from, its rounds behind them, {player: {position, diff}}) from games before the round
    only: this season's from Round 2; last season's (rounds None) up to Round 1, as only some clubs play the Opening
    Round, and while nothing has been played."""
    if not games:
        return None, None, {}
    start, played = queries.round_start(conn, season, round_)
    current = round_ > 1 and played > 0
    source = season if current else season - 1
    if source < ROLE_FIRST_SEASON:
        return None, None, {}
    clubs = {f["fixture_id"]: (f["home"], f["away"]) for f in fixtures}
    opponents = {}
    for g in games:
        home, away = clubs[g["fixture_id"]]
        if g["team"] in (home, away):
            opponents[g["player_id"]] = away if g["team"] == home else home
    rows = [row for r in queries.dvp_games(conn, source) if (row := DvpRow(*r)).date < start]
    positions = queries.positions_in_force(conn, season, round_)
    return source, played if current else None, match_ups(*prepare(rows, source), positions, opponents)


@app.get("/api/fantasy/trends/seasons", response_model=list[TrendSeason])
def fantasy_trend_seasons(conn=Depends(get_conn)):
    seen, out = set(), []
    for season, source, rounds in queries.trend_seasons(conn):
        if season not in seen:
            seen.add(season)
            out.append({"season": season, "source": source, "rounds": list(rounds)})
    return out


@app.get("/api/fantasy/trends", response_model=TrendBoard)
def fantasy_trends(season: int, round: int | None = Query(None, ge=-1), window: int = DEFAULT_WINDOW,
                   view: str = "movers", measure: str | None = None, direction: str = "up",
                   position: str | None = None, q: str | None = Query(None, max_length=40),
                   limit: int = Query(30, ge=1, le=500), conn=Depends(get_conn)):
    if window not in WINDOWS or view not in VIEWS or direction not in DIRECTIONS:
        raise HTTPException(status_code=422, detail="window must be 3, 5 or 8; view, direction must be valid")
    if view == "movers":
        measure = None
    else:
        measure = measure or DEFAULT_MEASURE[view]
        if measure not in VIEW_MEASURES[view]:
            raise HTTPException(status_code=422, detail=f"measure {measure!r} isn't in the {view} view")
    pos = position.upper() if position else None
    if pos is not None and pos not in POSITIONS:
        raise HTTPException(status_code=422, detail=f"position must be one of {', '.join(POSITIONS)}")
    found = next(((src, rounds) for s, src, rounds in queries.trend_seasons(conn) if s == season), None)
    if found is None:
        raise HTTPException(status_code=404, detail=f"No player trends for {season}")
    source, rounds = found
    round_ = max(rounds) if round is None else round
    if round_ not in rounds:
        raise HTTPException(status_code=404, detail=f"No player trends for {season} after round {round_}")
    records = [TrendRecord(pid, name, team, list(positions), games, sfp, rfp, impact, unusual, drivers or [],
                           measures or {}, proj, prior, last_round_, missed)
               for pid, name, team, positions, games, sfp, rfp, impact, unusual, drivers, measures, proj,
               prior, last_round_, missed
               in queries.trend_rows(conn, season, source, round_, window)]
    injured = _injured(conn, season, round_, rounds)
    records = [r for r in records if r.player_id not in injured and (round_ < 0 or r.games_missed < ABSENT_GAMES)]
    label, ranked = rank_records(records, view, measure, direction)
    ranked = [r for r in ranked if matches(r, pos, q)]
    shown = measure or "fantasy_points"
    rows = []
    for i, r in enumerate(ranked[:limit], start=1):
        season_v, recent_v = values(r, shown)
        rows.append({"rank": i, "player_id": r.player_id, "name": r.name, "team": r.team, "positions": r.positions,
                     "games": r.games, "season_value": season_v, "recent_value": recent_v, "gap": gap(r, shown),
                     "impact": r.impact, "unusual": r.unusual,
                     "drivers": [{k: d.get(k) for k in ("measure", "season", "recent")} for d in r.drivers],
                     "projected_avg": r.projected_avg, "prior_games": r.prior_games, "last_round": r.last_round,
                     "games_missed": r.games_missed})
    return {"season": season, "round": round_, "source": source, "window": window, "view": view, "measure": measure,
            "direction": direction, "ranking": label, "total": len(ranked), "rows": rows}


@app.get("/api/fantasy/roles/seasons", response_model=list[RoleSeason])
def fantasy_role_seasons(conn=Depends(get_conn)):
    return [{"season": s, "latest_round": r} for s, r in queries.role_seasons(conn, ROLE_FIRST_SEASON)]


@app.get("/api/fantasy/roles", response_model=RoleBoard)
def fantasy_roles(season: int | None = None, stat: str = "cba", team: str | None = None, conn=Depends(get_conn)):
    if stat not in ROLE_STATS:
        raise HTTPException(status_code=422, detail=f"stat must be one of {', '.join(ROLE_STATS)}")
    if team is not None and team not in queries.team_names(conn):
        raise HTTPException(status_code=422, detail=f"Unknown team {team!r}")
    seasons = [s for s, _ in queries.role_seasons(conn, ROLE_FIRST_SEASON)]
    season = season if season is not None else (seasons[0] if seasons else None)
    if season is None or season not in seasons:
        raise HTTPException(status_code=404, detail=f"No role data for {season}")
    games = [RoleGame(*row) for row in queries.role_games(conn, season)]
    rounds, players = build_board(games, stat, team)
    return {"season": season, "stat": stat, "team": team, "rounds": rounds, "players": players}


@app.get("/api/fantasy/dvp", response_model=DvpBoard)
def fantasy_dvp(season: int | None = None, conn=Depends(get_conn)):
    seasons = [s for s, _ in queries.role_seasons(conn, ROLE_FIRST_SEASON)]
    season = season if season is not None else (seasons[0] if seasons else None)
    if season is None or season not in seasons:
        raise HTTPException(status_code=404, detail=f"No fantasy data for {season}")
    games, previous = prepare([DvpRow(*row) for row in queries.dvp_games(conn, season)], season)
    return {"season": season, **build_dvp(games, previous)}


@app.get("/api/fantasy/byes", response_model=ByeBoard)
def fantasy_byes(season: int | None = None, conn=Depends(get_conn)):
    """Each bye round's clubs and the top players who miss it: the latest season on its latest projection, earlier ones on
    the pre-season projection (what a drafter had to go on)."""
    seasons = queries.fantasy_seasons(conn)          # newest first
    season = season if season is not None else (seasons[0][0] if seasons else None)
    source, rounds = _fantasy_season(conn, season)
    after = rounds[-1] if season == seasons[0][0] else rounds[0]
    players = [{"rank": rank, "player_id": r[0], "name": r[1], "team": r[2], "positions": list(r[3]), "avg": r[9]}
               for rank, r in enumerate(queries.fantasy_board(conn, season, source, after)[:BYE_TOP], start=1)]
    games = [ByeGame(*g) for g in queries.season_fixture(conn, season)]
    return {"season": season, "round": after, "top": BYE_TOP, **build_byes(games, players)}


def _with_without_players(conn) -> tuple[int, list[dict], dict[str, str], list[Appearance]]:
    """(the latest season played, everyone who played in it or the one before, each player's club now, their games)."""
    seasons = [s for s, _ in queries.role_seasons(conn, ROLE_FIRST_SEASON)]
    if not seasons:
        raise HTTPException(status_code=404, detail="No games played yet")
    listed = queries.list_clubs(conn, queries.list_season(conn))
    rows = [Appearance(*r) for r in queries.appearances(conn, first_season(seasons[0], DEFAULT_BACK), seasons[0], MIN_TOG)]
    return seasons[0], list_players(rows, listed), listed, rows


@app.get("/api/fantasy/with-without/players", response_model=WithWithoutPlayers)
def with_without_players(conn=Depends(get_conn)):
    season, players, _, _ = _with_without_players(conn)
    return {"season": season, "players": players}


@app.get("/api/fantasy/with-without", response_model=WithWithoutBoard)
def with_without(player: str, view: str = "benefits", back: str = DEFAULT_BACK, conn=Depends(get_conn)):
    """Teammates with and without a player (benefits), or a player with and without each teammate (player)."""
    if view not in WITH_WITHOUT_VIEWS:
        raise HTTPException(status_code=422, detail=f"view must be one of {', '.join(WITH_WITHOUT_VIEWS)}")
    if back not in LOOK_BACKS:
        raise HTTPException(status_code=422, detail=f"back must be one of {', '.join(LOOK_BACKS)}")
    season, players, listed, played = _with_without_players(conn)
    chosen = next((p for p in players if p["player_id"] == player), None)
    if chosen is None:
        raise HTTPException(status_code=404, detail=f"No games this season or last for player {player!r}")
    first, team = first_season(season, back), chosen["team"]
    games = ClubGames([ClubRow(*r) for r in queries.club_rows(conn, team, first, season)])
    rows = compare(games, view, chosen["player_id"], back, team, listed,
                   {x.player_id for x in played if x.team == team})      # wherever they have played since
    positions = queries.latest_positions(conn)
    for r in rows:
        r["positions"] = positions.get(r["player_id"], [])
    return {"view": view, "back": back, "first_season": first, "season": season, "player": chosen,
            "missed": games.missed_by(chosen["player_id"]), "rows": rows}


@app.get("/api/fantasy/out-of-position/seasons", response_model=list[OutOfPositionSeason])
def out_of_position_seasons(conn=Depends(get_conn)):
    updates = queries.position_updates(conn, POSITION_FIRST_SEASON)
    return [{"season": s, "rounds": [-1, *rounds], "updates": [r - 1 for r in updates.get(s, [])]}
            for s, rounds in queries.position_seasons(conn, POSITION_FIRST_SEASON)]


@app.get("/api/fantasy/out-of-position/updates", response_model=PositionUpdates)
def out_of_position_updates(season: int | None = None, window: int = DEFAULT_WINDOW, conn=Depends(get_conn)):
    """Each AFL Fantasy position update of a season (default: the latest with one) and whether DPP watch flagged it."""
    if window not in WINDOWS:
        raise HTTPException(status_code=422, detail="window must be 3, 5 or 8")
    all_updates = queries.position_updates(conn, POSITION_FIRST_SEASON)
    season = season if season is not None else max(all_updates, default=None)
    if season is None or season not in all_updates:
        raise HTTPException(status_code=404, detail=f"No AFL Fantasy position updates for {season}")
    played = [-1, *dict(queries.position_seasons(conn, POSITION_FIRST_SEASON))[season]]
    rows = [RoleRow(*r) for r in queries.role_rows(conn, season)]
    clubs = queries.list_clubs(conn, season)
    reports = queries.injury_reports(conn, season)
    updates, since = [], -1
    for from_round in all_updates[season]:
        rounds = [r for r in played if since <= r < from_round]
        checked = check_update(rows, queries.positions_in_force(conn, season, from_round - 1),
                               queries.positions_in_force(conn, season, from_round), season, rounds, window,
                               {r: queries.fantasy_injuries(conn, season, False, r) for r in rounds})
        boards = {r: Games(rows, season, r) for r in {g["flagged_round"] for g in checked["gained"]} if r is not None}
        for g in checked["gained"]:                          # as at the board that flagged him, where he was playing then
            r = g["flagged_round"]
            g["reason"] = g["swap"] = None
            if r is not None:
                g["reason"] = explain(boards[r], g["flagged_team"], g["player_id"], g["role"], reports, clubs if r >= 0 else None)
                g["swap"] = swap(boards[r], g["flagged_team"], g["player_id"], g["role"])
        updates.append({"after_round": from_round - 1, "gained": checked["gained"],
                        "not_given": sum(not c["hit"] for c in checked["calls"])})
        since = from_round - 1
    names = queries.player_names(conn, [g["player_id"] for u in updates for g in u["gained"]])
    for u in updates:
        for g in u["gained"]:
            g |= {"name": names[g["player_id"]], "team": clubs.get(g["player_id"], "")}
        u["gained"].sort(key=lambda g: g["name"])
    return {"season": season, "window": window, "updates": updates[::-1]}


@app.get("/api/fantasy/out-of-position", response_model=OutOfPositionBoard)
def out_of_position(season: int | None = None, round: int | None = Query(None, ge=-1), window: int = DEFAULT_WINDOW,
                    conn=Depends(get_conn)):
    if window not in WINDOWS:
        raise HTTPException(status_code=422, detail="window must be 3, 5 or 8")
    seasons = {s: [-1, *rounds] for s, rounds in queries.position_seasons(conn, POSITION_FIRST_SEASON)}
    season = season if season is not None else max(seasons, default=None)
    if season is None or season not in seasons:
        raise HTTPException(status_code=404, detail=f"No AFL Fantasy positions for {season}")
    round_ = seasons[season][-1] if round is None else round
    if round_ not in seasons[season]:
        raise HTTPException(status_code=404, detail=f"Round {round_} of {season} hasn't been played")
    rows = [RoleRow(*r) for r in queries.role_rows(conn, season)]
    board = find_out_of_position(rows, queries.positions_in_force(conn, season, round_ + 1), season, round_,
                                 window, _injured(conn, season, round_, seasons[season]))
    clubs, games = queries.list_clubs(conn, season), Games(rows, season, round_)
    reports = queries.injury_reports(conn, season)
    for p in board["players"]:
        p["reason"] = explain(games, p["team"], p["player_id"], p["role"], reports, clubs if round_ >= 0 else None)
        p["swap"] = swap(games, p["team"], p["player_id"], p["role"])
    if round_ == -1:   # before the season: the club he is at now, not the one he finished last season with
        for p in board["players"]:
            p["team"] = clubs.get(p["player_id"], p["team"])
    return {"season": season, "round": round_, "window": window, **board}
