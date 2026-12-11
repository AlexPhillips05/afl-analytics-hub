"""AFL Analytics Hub API: serves predictions already computed by data_pipeline/ (predict_round.py, seed_backtest.py).

Run (backend venv active, from backend/):  uvicorn app.main:app --reload
"""
from itertools import groupby

import psycopg2
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import queries
from app.db import get_conn
from app.metrics import match_bits, summarise, tip_correct
from app.ratings import RatingRow, build_history
from app.schemas import (Accuracy, Game, Health, Ladder, LadderProjection, LadderRun, LadderTeam, RatingHistory, Ratings, Result, RoundAccuracy, RoundInfo, RoundTips, SeasonInfo, Source,
                         TeamRating)

app = FastAPI(title="AFL Analytics Hub API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["GET"])  # Next.js dev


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


def _game(row: dict) -> Game:
    result = None
    if row["home_score"] is not None:
        h, a = row["home_score"], row["away_score"]
        p = row["home_win_prob"]
        result = Result(home_score=h, away_score=a, home_margin=h - a, tip_correct=tip_correct(p, h, a),
                        margin_error=abs(row["pred_home_margin"] - (h - a)), bits=match_bits(p, h, a))
    return Game(**{k: row[k] for k in Game.model_fields if k != "result"}, result=result)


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
    return RoundTips(season=season, round_number=round, round_name=games[0]["round_name"], source=source,
                     games=[_game(g) for g in games])


def _metrics(games: list[dict]) -> dict:
    return summarise([(g["home_win_prob"], g["pred_home_margin"], g["home_score"], g["away_score"]) for g in games])


@app.get("/api/accuracy", response_model=Accuracy)
def accuracy(season: int | None = None, source: Source = "live", conn=Depends(get_conn)):
    """Season accuracy over locked tips for played games. Default season: the latest with predictions."""
    if season is None:
        season = queries.latest_season(conn, source)
        if season is None:
            raise HTTPException(404, f"No {source} predictions")
    games = queries.scored_games(conn, source, season)
    rounds = [
        RoundAccuracy(round_number=r, round_name=group[0]["round_name"], **_metrics(group))
        for r, group in ((r, list(g)) for r, g in groupby(games, key=lambda g: g["round_number"]))
    ]
    return Accuracy(season=season, source=source, rounds=rounds, **_metrics(games))


@app.get("/api/ratings", response_model=Ratings)
def ratings(conn=Depends(get_conn)):
    rows = queries.ratings(conn)
    return Ratings(
        as_of=rows[0][2] if rows else None, config_name=rows[0][3] if rows else None,
        ratings=[TeamRating(rank=i, team=team, rating=rating) for i, (team, rating, _, _) in enumerate(rows, start=1)],
    )


@app.get("/api/ratings/seasons", response_model=list[int])
def rating_seasons(conn=Depends(get_conn)):
    return queries.rating_seasons(conn)


@app.get("/api/ratings/history", response_model=RatingHistory)
def rating_history(season: int | None = None, conn=Depends(get_conn)):
    """Each club's rating after every game of a season, by round slot. Default: the latest season with ratings."""
    if season is None:
        seasons = queries.rating_seasons(conn)
        season = seasons[0] if seasons else None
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


@app.get("/api/ladder", response_model=Ladder)
def ladder(season: int | None = None, conn=Depends(get_conn)):
    """Actual standings for any season with results or fixtures, plus the stored projection when there is one.

    Order: points, percentage, points for, club name (the same rules as data_pipeline/ladder/standings.py). Before
    a game is played every club is level, so clubs are ordered by projected points then projected percentage.
    """
    if season is None:
        seasons = queries.ladder_seasons(conn)
        season = seasons[0] if seasons else None
    rows = queries.ladder_rows(conn, season) if season is not None else []
    if not rows:
        raise HTTPException(404, f"No ladder for {season}")
    as_of, latest_round, unplayed = queries.ladder_meta(conn, season)
    projected = {r[0]: r for r in queries.ladder_projection_rows(conn, season)}
    ratings = queries.ladder_ratings(conn, season)

    teams = []
    for name, played, wins, losses, draws, pf, pa in rows:
        p = projected.get(name)
        teams.append(dict(
            team=name, played=played, wins=wins, losses=losses, draws=draws, points_for=pf, points_against=pa,
            percentage=min(_percentage(pf, pa), 9999.0),   # JSON can't carry infinity (unbeaten, nothing conceded)
            points=4 * wins + 2 * draws,
            rating=ratings.get(name),
            projection=LadderProjection(expected_wins=p[3], expected_points=p[4], expected_percentage=p[5],
                                        finals=p[6], top4=p[7], first=p[8], positions=p[9]) if p else None,
        ))
    if as_of is None and projected:
        teams.sort(key=lambda t: (-t["projection"].expected_points if t["projection"] else 0,
                                  -t["projection"].expected_percentage if t["projection"] else 0, t["team"]))
    else:
        teams.sort(key=lambda t: (-t["points"], -t["percentage"], -t["points_for"], t["team"]))

    any_run = next(iter(projected.values()), None)
    return Ladder(
        season=season, finals_spots=10 if season >= 2026 else 8, as_of=as_of, latest_round=latest_round,
        status="pre-season" if as_of is None else "in-progress" if unplayed else "final",
        projection_run=LadderRun(simulations=any_run[1], generated_at=any_run[2]) if any_run else None,
        points_per_elo=queries.points_per_elo(conn),
        teams=[LadderTeam(rank=i, **t) for i, t in enumerate(teams, start=1)],
    )
