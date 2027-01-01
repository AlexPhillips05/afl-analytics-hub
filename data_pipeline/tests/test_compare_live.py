from compare_live import Measure, compare

AVG = Measure("Averages", 1.5, "{:.1f}", "t", "")
PRE = (2027, -1)


def test_small_gaps_match():
    fine, lines = compare(AVG, (PRE, {"a": ("A", 99.9)}), (PRE, {"a": ("A", 100.1)}))
    assert fine
    assert lines == ["Averages: 1 compared, 0 more than 1.5 apart (biggest 0.2)"]


def test_big_gaps_are_listed_biggest_first_and_cut():
    live = {str(i): (f"P{i}", 50.0 + 2 + i) for i in range(7)}
    local = {str(i): (f"P{i}", 50.0) for i in range(7)}
    fine, lines = compare(AVG, (PRE, live), (PRE, local))
    assert not fine
    assert lines[1] == "    P6: live 58.0, local 50.0"
    assert len(lines) == 7 and lines[-1] == "    and 2 more"


def test_rows_on_one_side_only_are_counted():
    fine, lines = compare(AVG, (PRE, {"a": ("A", 1.0), "b": ("B", 1.0)}), (PRE, {"a": ("A", 1.0)}))
    assert not fine
    assert lines[0].endswith("only on live 1, only on local 0")


def test_different_points_in_the_season_are_not_compared():
    fine, lines = compare(AVG, ((2027, 3), {"a": ("A", 1.0)}), (PRE, {"a": ("A", 1.0)}))
    assert not fine
    assert "live has 2027 after round 3, local 2027 after round -1" in lines[0]


def test_nothing_on_either_side_is_fine():
    assert compare(AVG, (None, {}), (None, {}))[0]
