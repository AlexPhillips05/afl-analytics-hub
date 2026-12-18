import pandas as pd
import pytest

from lineups.model import LineupModel, LineupSettings
from lineups.run import backtest_sides, load_adopted
from lineups.values import ValueSettings


def test_backtest_sides_are_holdout_beta_times_each_sides_delta():
    rows = []
    for m in ("m1", "m2"):
        for team in ("A", "B"):
            for p in range(22):
                pid = f"{team}{p}" if not (m == "m2" and team == "A" and p == 0) else "A99"
                rows.append(dict(match_id=m, season=2023, date=m, team=team, player_id=pid, position="C",
                                 rating_points=30.0 if pid == "A0" else 10.0))
    games = pd.DataFrame(rows)
    history = pd.DataFrame({"match_id": ["m1", "m2"], "home_team": ["A", "A"], "away_team": ["B", "B"]})
    model = LineupModel(LineupSettings(ValueSettings(half_life=1e9, shrink=0.0), 1e9), replacement=5.0, beta=9.0,
                        points_per_unit=1.0, holdout_beta=2.0, adopted=True, trained_seasons=(2013, 2026))
    sides = backtest_sides(games, history, model)
    assert sides["m1"] == (0.0, 0.0)            # first games: every value is the replacement level, delta 0
    # m2 (no shrinkage, baseline = m1's 22 x 5 = 110): A = 21 x 10 + debutant 5 = 215 -> delta 105;
    # B = 22 x 10 = 220 -> delta 110. Times holdout beta 2. A is 10 Elo points worse off than B.
    assert sides["m2"] == (pytest.approx(210.0), pytest.approx(220.0))


def test_load_adopted_ignores_missing_or_rejected_models(tmp_path):
    from lineups.model import save
    assert load_adopted(tmp_path / "none.joblib") is None
    rejected = LineupModel(LineupSettings(ValueSettings(), 8.0), 5.0, 1.0, 1.0, 1.0, False, (2013, 2026))
    save(rejected, tmp_path / "r.joblib")
    assert load_adopted(tmp_path / "r.joblib") is None


def test_stale_reason_flags_missing_or_old_player_data():
    from datetime import date
    from lineups.run import stale_reason
    assert "no player" in stale_reason(None, date(2027, 4, 1))
    assert "older" in stale_reason(date(2027, 3, 20), date(2027, 4, 1))
    assert stale_reason(date(2027, 4, 1), date(2027, 4, 1)) is None
    assert stale_reason(date(2027, 4, 1), None) is None


def _adopted():
    return LineupModel(LineupSettings(ValueSettings(), 8.0), 5.0, 1.0, 1.0, 1.0, True, (2013, 2026))


def test_tip_lineups_is_plain_elo_when_no_model_is_adopted():
    from lineups.run import tip_lineups

    def boom(*a):
        raise AssertionError("must not run")
    assert tip_lineups(None, [("f", 2027, "A", "B", "V")], load=lambda: None, adjust=boom) == ({}, "")


def test_tip_lineups_adopted_returns_adjustments_and_version_suffix():
    from lineups.run import tip_lineups
    got = tip_lineups(None, [("f", 2027, "A", "B", "V")], load=_adopted, adjust=lambda c, m, u: {"f": "x"})
    assert got == ({"f": "x"}, "+lineup:rating_points")


def test_tip_lineups_falls_back_to_plain_elo_loudly_when_adjusting_fails(capsys):
    from lineups.run import tip_lineups

    def broken(*a):
        raise ValueError("unknown fixture")
    assert tip_lineups(None, [("f", 2027, "A", "B", "V")], load=_adopted, adjust=broken) == ({}, "")
    assert "unknown fixture" in capsys.readouterr().err


def _tiny_world():
    rows = []
    for i, m in enumerate(("m1", "m2", "m3")):
        for team in ("A", "B"):
            for p in range(5):
                if m == "m3" and team == "A" and p == 0:
                    continue
                rows.append(dict(match_id=m, season=2023, date=f"2023-0{i + 1}", team=team, player_id=f"{team}{p}",
                                 position="C", rating_points=(30.0 if (m, team, p) == ("m1", "A", 0) else 10.0)
                                 + (100.0 if (m, team, p) == ("m3", "A", 0) else 0.0)))
    # A0 plays m1 (30) and m2 (10); m3 is his missed game. A later game (never played here) must not leak.
    history = pd.DataFrame({"match_id": ["m1", "m2", "m3"], "home_team": ["A"] * 3, "away_team": ["B"] * 3})
    return pd.DataFrame(rows), history


def test_backtest_notes_use_values_before_the_match():
    from lineups.run import backtest_notes
    games, history = _tiny_world()
    model = LineupModel(LineupSettings(ValueSettings(half_life=1e9, shrink=0.0), 1e9), replacement=5.0, beta=9.0,
                        points_per_unit=1.0, holdout_beta=2.0, adopted=True, trained_seasons=(2013, 2026))
    notes = backtest_notes(games, history, model, {"A0": "Zero A"}, {(2023, "A"): {f"A{p}" for p in range(5)}},
                           {"m1": "R1", "m2": "R2", "m3": "R3"})
    assert notes["m1"] == []
    out = [n for n in notes["m3"] if n["player"] == "Zero A"]
    assert len(out) == 1 and out[0]["change"] == "out"
    assert out[0]["elo"] == pytest.approx(-2.0 * ((30 + 10) / 2 - 5.0))      # value after m2, not later


def test_note_state_adds_every_game():
    from lineups.run import note_state
    games, _ = _tiny_world()
    model = LineupModel(LineupSettings(ValueSettings(half_life=1e9, shrink=0.0), 1e9), replacement=5.0, beta=9.0,
                        points_per_unit=1.0, holdout_beta=2.0, adopted=True, trained_seasons=(2013, 2026))
    st = note_state(games, model, {"m1": "R1", "m2": "R2", "m3": "R3"})
    assert st.history("A").recent[-1][1] == "R3" and "A0" in st.history("A").ever
    assert st.value("A0", 5.0) == pytest.approx(20.0)
