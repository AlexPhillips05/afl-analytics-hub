from dataclasses import replace
from datetime import date

import pytest

from app.out_of_position import RoleRow
from app.role_reasons import Games, explain, swap


def row(player, round_, team="Port Adelaide", tog=80, season=2026, **jobs):
    return RoleRow(player, player.title(), team, f"{season}-{round_}", season, round_, date(season, 4, round_), "C", tog, 80,
                   jobs.get("cba", 0), jobs.get("ruck", 0), 0, 0, 0, 0, jobs.get("kick_ins", 0))


def season(last=5, job="cba", before=2, after=16, holder=16, total=80, tog=80):
    """Ten rounds: Butters does `holder` of the job to round `last`, then Bergman goes from `before` to `after`."""
    rows = []
    for r in range(1, 11):
        out = r > last
        mine = after if out else before
        rows.append(row("bergman", r, **{job: mine}))
        if not out:
            rows.append(row("butters", r, tog=tog if r == last else 80, **{job: holder}))
        rows.append(row("rest", r, **{job: total - mine - (0 if out else holder)}))
    return rows


def reason(rows, role="INS", reports=None, listed=None, after=10, season_=2026):
    return explain(Games(rows, season_, after), "Port Adelaide", "bergman", role, reports or {}, listed)


HOME = {p: "Port Adelaide" for p in ("bergman", "butters", "rest")}


def test_a_missing_teammate_who_did_the_job_is_the_reason():
    got = reason(season(), listed=HOME, reports={"butters": [(date(2026, 3, 1), "Hamstring", "Test"),       # an old one
                                                             (date(2026, 4, 8), "Ankle", "1-2 weeks"),
                                                             (date(2026, 6, 1), "Knee", "Season")]})         # not known yet
    assert got["job"] == "centre_bounces"
    assert (got["with_share"], got["without_share"]) == (pytest.approx(0.1), pytest.approx(0.8))     # of 80 / 4
    assert got["players"] == [{"name": "Butters", "status": "injured", "injury": "Ankle", "estimated_return": "1-2 weeks"}]


def test_left_the_club_or_simply_not_picked():
    assert reason(season(), listed=HOME)["players"][0]["status"] == "out"
    assert reason(season(), listed=HOME | {"butters": "Geelong"})["players"][0]["status"] == "left"
    assert reason(season(), listed=None)["players"][0]["status"] == "out"      # before a season: last season's games


def test_no_reason_without_the_job_the_gain_or_the_absence():
    assert reason(season(holder=2)) is None                    # he didn't do the job
    assert reason(season(after=3)) is None                     # and nor does the player do more of it
    assert reason(season(last=10)) is None                     # still playing
    assert reason(season(last=9)) is None                      # one game isn't enough
    assert reason(season(), role="OUT") is None and reason(season(), role="FWD") is None
    assert reason(season(), after=5) is None                   # as at the board: he was still in then


def test_each_job_and_a_game_left_early_counts_as_missed():
    assert reason(season(job="ruck", holder=50), role="RUC")["job"] == "ruck_contests"
    assert reason(season(job="kick_ins", total=10, before=0, after=3, holder=4), role="DEF")["job"] == "kick_ins"
    assert reason(season(last=9, tog=10)) is not None          # hurt in round 9: out for rounds 9 and 10


def test_the_teammate_who_did_most_comes_first():
    rows = season() + [row("rozee", r, cba=10) for r in range(1, 6)]
    assert [p["name"] for p in reason(rows)["players"]] == ["Butters", "Rozee"]


def test_a_missing_ruckman_does_not_explain_a_midfielder():
    rows = [replace(x, ruck=50) if x.player_id == "butters" else x for x in season()]
    assert reason(rows) is None


def swapped(greene=("FF", "C"), mate=("C", "FF"), at=10):
    """Fifteen rounds; after round `at` each goes from his first position to his second (a midfielder has 60% of the
    centre bounces, a forward has shots at goal)."""
    def game(player, r, position):
        x = row(player, r, cba=12 if position == "C" else 0)
        return replace(x, position=position, goals=3 if position == "FF" else 0)
    rows = [row("rest", r, cba=68) for r in range(1, 16)]
    for r in range(1, 16):
        rows += [game("greene", r, greene[r > at]), game("mate", r, mate[r > at])]
    return rows


def test_a_teammate_who_moved_the_other_way_is_a_swap():
    find_swap = lambda rows, role="INS": swap(Games(rows, 2026, 15), "Port Adelaide", "greene", role)    # noqa: E731
    assert find_swap(swapped()) == {"name": "Mate", "role": "FWD"}
    assert find_swap(swapped(mate=("C", "C"))) is None                       # he stayed put
    assert find_swap(swapped(mate=("C", "CHB"))) is None                     # he went somewhere else
    assert find_swap(swapped(greene=("C", "C"))) is None                     # not a new role
    assert find_swap(swapped(("C", "FF"), ("FF", "C")), "FWD") is None       # forwards: no better than chance
    assert find_swap(swapped(at=13)) is None                                 # two games in the new role so far
    assert find_swap([x for x in swapped() if x.player_id != "greene" or x.round > 7]) is None      # three before
