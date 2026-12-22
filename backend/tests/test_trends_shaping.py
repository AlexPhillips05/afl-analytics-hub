from app.trends import TrendRecord, rank_records


def rec(pid, impact, unusual, cba=(0.2, 0.2), name=None, positions=("MID",), contribution=None, missed=0):
    if contribution is None:
        contribution = 3.0 if (impact or unusual) >= 0 else -3.0
    drivers = [{"measure": "fantasy_points", "season": 80.0, "recent": 90.0, "contribution": contribution}]
    return TrendRecord(player_id=pid, name=name or pid, team="Sydney", positions=list(positions), games=9,
                       season_fp=80.0, recent_fp=90.0, impact=impact, unusual=unusual, drivers=drivers,
                       measures={"fantasy_points": [80.0, 90.0], "cba_share": list(cba)}, projected_avg=88.0,
                       games_missed=missed)


def test_movers_rank_by_impact_then_fall_back_to_size():
    rs = [rec("a", 2.0, 1.0), rec("b", 5.0, -3.0), rec("c", -4.0, 2.5)]
    label, up = rank_records(rs, "movers", None, "up")
    assert label == "impact" and [r.player_id for r in up] == ["b", "a"]
    assert [r.player_id for r in rank_records(rs, "movers", None, "down")[1]] == ["c"]
    size = [rec("a", None, 1.0), rec("b", None, -3.0), rec("c", None, 2.5)]
    label, up = rank_records(size, "movers", None, "up")
    assert label == "size" and [r.player_id for r in up] == ["c", "a"]


def test_measure_views_rank_by_gap_and_skip_missing():
    rs = [rec("a", 1, 1, cba=(0.1, 0.5)), rec("b", 1, 1, cba=(0.4, 0.2)), rec("c", 1, 1, cba=(None, 0.3))]
    label, up = rank_records(rs, "role", "cba_share", "up")
    assert label == "gap" and [r.player_id for r in up] == ["a"]
    assert [r.player_id for r in rank_records(rs, "role", "cba_share", "down")[1]] == ["b"]


def ids(rs, view="movers", measure=None, direction="up"):
    return [r.player_id for r in rank_records(rs, view, measure, direction)[1]]


def test_impact_ranking_drops_players_who_missed_games():
    rs = [rec("a", 5.0, 1.0, missed=2), rec("b", 4.0, 1.0, missed=1), rec("c", 3.0, 1.0, missed=0)]
    assert ids(rs) == ["b", "c"]


def test_impact_ranking_drops_small_drivers_in_the_lists_direction():
    rs = [rec("a", 5.0, 1.0, contribution=0.9), rec("b", 4.0, 1.0, contribution=1.0),
          rec("c", -4.0, -1.0, contribution=-0.9), rec("d", -3.0, -1.0, contribution=-1.0),
          rec("e", 2.0, 1.0, contribution=-2.0)]
    assert ids(rs) == ["b"]
    assert ids(rs, direction="down") == ["d"]


def test_record_without_a_driver_fails_the_filter():
    r = rec("a", 5.0, 1.0)
    r.drivers = []
    assert ids([r]) == []


def test_size_ranking_and_measure_views_are_unfiltered():
    rs = [rec("a", None, 2.0, contribution=0.1, missed=5), rec("b", None, 1.0)]
    assert ids(rs) == ["a", "b"]
    gone = [rec("a", 5.0, 1.0, cba=(0.1, 0.5), contribution=0.1, missed=5)]
    assert ids(gone) == []
    assert ids(gone, "points", "fantasy_points") == ["a"]
    assert ids(gone, "role", "cba_share") == ["a"]
