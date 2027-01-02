"""A past season as the squad solver's check needs it: prices for every round, which rounds are byes, the rules scaled
to that season's prices, and what was projected at each point. Pure."""
import numpy as np
import pandas as pd

from fantasy_classic.prices import START_MAGIC, simulate_prices
from fantasy_classic.real import real_magic

RULES = {"squad": {"DEF": 8, "MID": 10, "RUC": 3, "FWD": 8}, "field": {"DEF": 6, "MID": 8, "RUC": 2, "FWD": 6},
         "byeBest": 18}
CAP = (18_400_000, START_MAGIC[2027])      # 2027's, and the starting magic number it goes with
TRADES, BYE_TRADES, MID_SEASON = 2, 3, 8   # the third trade is for the mid-season byes, not the early ones
CLUBS = 18
AHEAD = 6


def rebuilt_prices(start: dict[str, int], scores: dict[str, dict[int, float]]) -> tuple[dict[int, dict[str, int]],
                                                                                       dict[int, float]]:
    """(round -> player -> price for it, round -> its magic number) from starting prices and real scores. `scores`:
    player -> round -> score. An Opening Round game moves the price after Round 1, with Round 1's."""
    ids = sorted(start)
    rounds = sorted({r for p in ids for r in scores.get(p, {})})
    plays = np.array([[[r in scores.get(p, {}) for r in rounds] for p in ids]])
    points = np.array([[[scores.get(p, {}).get(r, 0.0) for r in rounds] for p in ids]])
    after, magic = simulate_prices(np.array([start[p] for p in ids], float), np.full((len(ids), 5), np.nan), plays,
                                   points)
    prices = {1: dict(start)}
    for c, r in enumerate(rounds):
        if r >= 1:
            prices[r + 1] = {p: int(v) for p, v in zip(ids, after[0, :, c])}
    return prices, {r: float(magic[0, c]) for c, r in enumerate(rounds)}


def priced_games(games: pd.DataFrame) -> pd.DataFrame:
    """The games whose scores prices are made from: without postponed Opening Round games (still round 0, but played on
    or after the season's first Round 1 game), which AFL Fantasy didn't price. Without this their scores would also be
    read long before they were played."""
    first = games[games["round_number"] == 1].groupby("season")["date"].min()
    return games[~((games["round_number"] == 0) & (games["date"] >= games["season"].map(first)))]


def with_prices(stored: dict[int, dict[str, int]], rows: pd.DataFrame,
                ids: dict[str, str]) -> dict[int, dict[str, int]]:
    """`stored` (round -> player -> price) plus `rows` (player_id, round, price) listed under another id in AFL
    Fantasy's file: `ids` is their id -> ours. A price already stored stays."""
    out = {r: dict(by) for r, by in stored.items()}
    for row in rows.itertuples(index=False):
        if row.player_id in ids:
            out.setdefault(int(row.round), {}).setdefault(ids[row.player_id], int(row.price))
    return out


def carried_prices(prices: dict[int, dict[str, int]]) -> dict[int, dict[str, int]]:
    """A player priced in an earlier round and not in a later one keeps his last price."""
    out, last = {}, {}
    for r in sorted(prices):
        last = {**last, **prices[r]}
        out[r] = last
    return out


def real_point_magic(prices: dict[int, dict[str, int]], scores: dict[str, dict[int, float]]) -> dict[int, float]:
    """real.real_magic, leaving Opening Round players out of Round 1 (their prices move twice), as real.compare does."""
    return real_magic({r: {p: v for p, v in by.items() if r != 1 or 0 not in scores.get(p, {})}
                       for r, by in prices.items()}, scores)


def naive_rounds(table: pd.DataFrame, naive: pd.DataFrame) -> pd.DataFrame:
    """The round table with last season's and this season's plain averages for scores, and the share of games played for
    chances: what a coach has without projections."""
    by = naive.set_index("player_id")
    games = table[table["game_key"].notna()].groupby("player_id").size()
    chance = (by["naive_games"] / games).clip(0, 1)
    on = table["game_key"].notna()
    return plain_rounds(table, naive).assign(chance=table["player_id"].map(chance).where(on, 0.0).fillna(0.0))


def plain_rounds(table: pd.DataFrame, naive: pd.DataFrame) -> pd.DataFrame:
    """naive_rounds' scores with our chances of playing."""
    by = naive.set_index("player_id")
    return table.assign(expected_score=table["player_id"].map(by["naive_rest_avg"]).where(table["game_key"].notna()))


def after_the_sheets(point: dict, next_round: int, teams: dict[str, str], named: set[str], clubs: set[str],
                     later: dict[tuple[str, int], float]) -> dict:
    """A point's players once the next round's sides are out: that round's chance is 1 or 0 for the clubs in it, and the
    weeks after are worked out from the sheet (`later`: (player, round) -> chance), as live."""
    def chance(player: str, r: int, now: float) -> float:
        if r == next_round and teams.get(player) in clubs:
            return float(player in named)
        return later.get((player, r), now)
    return {**point, "players": [{**p, "games": [
        g and {**g, "chance": round(float(chance(p["id"], r, g["chance"])), 4)}
        for r, g in zip(point["rounds"], p["games"])]} for p in point["players"]]}


def round_games(starts: pd.DataFrame, lists: pd.DataFrame, games: pd.DataFrame, season: int) -> dict[int, dict]:
    """round -> player -> [his club's start (epoch ms), his time on ground %, or None if he didn't play]: everyone on a
    club's list or who played for it, from Round 1. A club's first game of a round. `starts`: game_key, season,
    round_number (as in matches, like the scores), team, start_ms."""
    s = starts[(starts["season"] == season) & (starts["round_number"] >= 1)].sort_values("start_ms", kind="stable")
    s = s.drop_duplicates(["round_number", "team"])
    listed = lists.loc[lists["season"] == season, ["team", "player_id"]]
    on = s.merge(games[["game_key", "team", "player_id", "time_on_ground"]], on=["game_key", "team"])
    out: dict[int, dict] = {int(r): {} for r in sorted(s["round_number"].unique())}
    for row in s.merge(listed, on="team").itertuples(index=False):
        out[int(row.round_number)][row.player_id] = [int(row.start_ms), None]
    for row in on.itertuples(index=False):
        out[int(row.round_number)][row.player_id] = [int(row.start_ms), float(row.time_on_ground)]
    return out


def bye_rounds(club_games: pd.DataFrame) -> list[int]:
    """Rounds from Round 1 in which a club had no game. `club_games`: round_number, team, one season."""
    clubs = club_games[club_games["round_number"] >= 1].groupby("round_number")["team"].nunique()
    return [int(r) for r, n in clubs.items() if n < CLUBS]


def season_rules(byes: list[int], start_magic: float) -> dict:
    """2027's rules, the cap scaled to what the season's prices would buy."""
    return {**RULES, "byeRounds": byes, "cap": int(round(CAP[0] * start_magic / CAP[1], -3))}


def trades_by_round(byes: list[int], last: int) -> dict[int, int]:
    return {r: BYE_TRADES if r in byes and r >= MID_SEASON else TRADES for r in range(2, last + 1)}


def solver_players(rounds: pd.DataFrame, prices: dict[str, int], positions: dict[str, list[str]],
                   later: dict[str, float]) -> list[dict]:
    """The solver's players, in id order: those with a price and a position. `rounds`: player_id, round_number, chance,
    expected_score (missing on a bye). `later`: each player's projected price AHEAD rounds on."""
    grid = rounds[rounds["round_number"] >= 1].sort_values(["player_id", "round_number"], kind="stable")
    out = []
    for player, g in grid.groupby("player_id", sort=True):
        if player not in prices or not positions.get(player):
            continue
        games = [None if pd.isna(e) else {"chance": round(float(c), 4), "score": round(float(e), 2)}
                 for c, e in zip(g["chance"], g["expected_score"])]
        out.append({"id": player, "positions": list(positions[player]), "price": int(prices[player]),
                    "games": games, "gain": round(float(later.get(player, prices[player]) - prices[player]))})
    return out
