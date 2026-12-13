"""The Brownlow count sheet's cells: one per round for a player, as the count stood after round `as_of`. Pure (main.py
supplies the rows from queries.brownlow_club_games and queries.brownlow_player_games)."""
from typing import NamedTuple


class PlayerGame(NamedTuple):
    fixture_id: str
    expected_votes: float | None      # None until the game is estimated
    actual_votes: int | None          # None until the season is counted


def sheet_cells(rounds: list[int], as_of: int, club_games: dict[int, int], player_games: dict[int, list[PlayerGame]],
                votes_so_far: float, expected_total: float, counted: bool) -> list[dict]:
    """One cell per entry of `rounds`. `club_games`: the player's club's home-and-away games per round;
    `player_games`: his played games per round.

    Rounds up to `as_of` show what happened: played (with an estimate), awaiting (played, not yet estimated), dnp (his
    club played without him) or bye. Later rounds are projected: his remaining expected votes spread evenly over his
    club's remaining games (a round with two games gets two shares), or bye where his club doesn't play.
    """
    remaining = sum(n for r, n in club_games.items() if r > as_of and r in rounds)
    rate = (expected_total - votes_so_far) / remaining if remaining else 0.0
    cells = []
    for r in rounds:
        cell = {"round": r, "status": "bye", "expected_votes": None, "actual_votes": None, "fixture_id": None}
        games = player_games.get(r, [])
        if r > as_of:
            if club_games.get(r):
                cell.update(status="projected", expected_votes=rate * club_games[r])
        elif games:
            estimated = [g.expected_votes for g in games if g.expected_votes is not None]
            cell["fixture_id"] = games[0].fixture_id
            if estimated:
                cell.update(status="played", expected_votes=sum(estimated),
                            actual_votes=sum(g.actual_votes or 0 for g in games) if counted else None)
            else:
                cell["status"] = "awaiting"
        elif club_games.get(r):
            cell["status"] = "dnp"
        cells.append(cell)
    return cells
